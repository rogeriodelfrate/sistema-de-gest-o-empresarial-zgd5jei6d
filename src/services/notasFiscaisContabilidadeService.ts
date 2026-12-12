// Fonte de verdade: a pasta mensal da Contabilidade lê DIRETO das notas fiscais
// emitidas (coleção `invoices` do módulo Fiscal), sem camada derivada e SEM
// cache armazenado: cada chamada refaz a leitura, então emissões e
// cancelamentos novos aparecem ao reabrir a pasta.
//
// Regras confirmadas pelo usuário (v0.0.995):
// - Uma nota = uma linha (NADA de deduzir/agregar fatura-mãe bipartida);
// - Entra na listagem de notas SOMENTE quem tem número oficial de documento
//   fiscal (numero_nfse OU numero_nfe_oficial). Registros sem número oficial —
//   em especial tipo_documento_financeiro='recebivel' com provedor='manual'
//   (parcelas de recebível financeiro, ex. REC-097/REC-103) — NÃO são notas e
//   ficam FORA (eram as linhas "#S/N");
// - Competência = MÊS DA DATA OFICIAL do documento fiscal: AAMM da chave de
//   acesso (quando existir) + dia do created do record; fallback created —
//   NUNCA o data_emissao, que é PRÉ-GRAVADO antes da autorização no provedor
//   (ex.: REC-103 gravou 30/11, mas a NFS-e 59 nasceu em 01/12, chave ...2612);
// - Notas manuais (lançamentos NÃO-sistema em accounting_invoices —
//   origem_lancamento='manual', 'drive_import' e os antigos com origem vazia:
//   001–006, 35, 37, NFS-e 1571/1572..., importados do Drive) voltam à pasta em
//   seção PRÓPRIA (campo `manuais`), FORA da listagem de notas, mas SOMAM ao
//   faturamento (v0.0.996) — contados UMA única vez, nunca reentra na lista;
// - Canceladas ficam em seção própria (riscadas, com motivo) e NÃO somam;
// - 'Operação Não Realizada' (MEDCOF 24694/24696/24699, v0.0.1010): seção
//   PRÓPRIA, riscadas, com o motivo, FORA de TODOS os totais;
// - Divisão por tipo mantida: servico (NFS-e) x produto (NF-e).

import pb from '@/lib/pocketbase/client'
import type { AccountingInvoiceModel, InvoiceModel, StatusChangeLog } from '@/types/erp'

export interface NotaContabilRow {
  id: string
  numero_nota: string
  valor_total: number
  cliente: string
  data_emissao: string // AAAA-MM-DD (data OFICIAL do documento fiscal)
  tipo: 'servico' | 'produto'
  cancelada: boolean
  motivo: string
  numero_fatura: string // REC-xxxx, só para referência interna/tooltip
  substitutiva: boolean
  origem?: 'sistema' | 'manual'
  /** true = seção 'Operação Não Realizada' (v0.0.1010) — fora dos totais */
  operacaoNaoRealizada?: boolean
}

export interface PastaMensalNotas {
  competencia: string // AAAA-MM
  servicosVivas: NotaContabilRow[]
  produtosVivas: NotaContabilRow[]
  canceladas: NotaContabilRow[]
  /**
   * 'Operação Não Realizada' (MEDCOF 24694/24696/24699) — seção própria,
   * riscadas, FORA de todos os totais (v0.0.1010). Canceladas comuns
   * continuam no campo `canceladas`.
   */
  operacaoNaoRealizada: NotaContabilRow[]
  /** Lançamentos manuais da competência — seção própria, NÃO somam aos totais */
  manuais: NotaContabilRow[]
  totalServicos: number
  totalProdutos: number
  totalGeral: number // vivas apenas; ONR, canceladas e manuais não somam
}

export interface NotasDoPeriodo {
  competenciaInicio: string // AAAA-MM
  competenciaFim: string // AAAA-MM
  /**
   * Notas vivas (não canceladas) do intervalo, ordenadas pelo nº da nota —
   * exclui as 'Operação Não Realizada' (campo próprio abaixo).
   */
  vivas: NotaContabilRow[]
  /** Notas canceladas do intervalo, ordenadas pelo nº da nota */
  canceladas: NotaContabilRow[]
  /** 'Operação Não Realizada' — seção própria, FORA de todos os totais */
  operacaoNaoRealizada: NotaContabilRow[]
  /** Lançamentos manuais do intervalo — seção própria, NÃO somam ao total */
  manuais: NotaContabilRow[]
}

// Cancelamento provado (v0.0.991): status = 'Cancelada' na fatura + motivo
// gravado em historico_status. Os blocos bipartidos (status_servico /
// status_produto = 'Cancelado') são o mesmo evento refletido por bloco.
// situacao_provedor NÃO existe em invoices (é campo de inbound_invoices) —
// nunca usado aqui como filtro (regra: campo suspeito esconde defeitos).
// Rejeitadas (v0.0.1015) não aparecem na listagem e não somam: se qualquer
// bloco fiscal veio rejeitado, a nota fica fora de tudo (sem seção própria).
const isRejeitada = (inv: InvoiceModel): boolean =>
  String(inv.status_servico || '')
    .toLowerCase()
    .includes('rejeitad') ||
  String(inv.status_produto || '')
    .toLowerCase()
    .includes('rejeitad')

const notasCanceladas = (inv: InvoiceModel): boolean =>
  inv.status === 'Cancelada' ||
  inv.status_servico === 'Cancelado' ||
  inv.status_produto === 'Cancelado'

// Precedência do número OFICIAL da nota (nunca o nº da fatura REC, nunca o
// numero_provedor — que guarda referências internas do provedor tipo
// "REC103_SRV_mx4krvdb", não o número do documento): numero_nfse →
// numero_nfe_oficial. Sem nenhum dos dois = NÃO é nota.
const numeroOficial = (inv: InvoiceModel): string =>
  String(inv.numero_nfse || '').trim() || String(inv.numero_nfe_oficial || '').trim()

// A nota só existe se foi de fato AUTORIZADA com número oficial:
// - fatura-mãe bipartida (nota_divisao='mae', agregadora da família) não entra —
//   as NOTAS são as filhas;
// - recebível financeiro (tipo_documento_financeiro='recebivel', parcela de
//   fatura REC sem emissão própria) não entra — eram as linhas "#S/N";
// - Rascunho/pré-gravação não entra;
// - sem numero_nfse E sem numero_nfe_oficial não entra.
const notaExiste = (inv: InvoiceModel): boolean => {
  if ((inv.nota_divisao || '') === 'mae') return false
  const extra = inv as InvoiceModel & { tipo_documento_financeiro?: string }
  if ((extra.tipo_documento_financeiro || '') === 'recebivel') return false
  if (inv.status === 'Rascunho') return false
  if (!numeroOficial(inv)) return false
  return true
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

// 'Operação Não Realizada' (v0.0.1010): as 3 notas MEDCOF (24694/24696/24699 —
// NF-e de produto, competência 11/2026) com manifestação ONR do destinatário e
// cancelamento pendente na SEFAZ/SIPET-SP. v0.0.1012/1013: no banco as TRÊS estão
// provedor='focus_nfe' (resgate/consulta v0.0.1003 pelo Focus) — o filtro antigo
// exigia provedor='manual' e não pegava NENHUMA (as três somavam como vivas).
// Critério ÚNICO que cobre as três de forma idêntica: o NÚMERO da nota em
// numero_nfe_oficial, presente nos 3 registros (o mesmo número é também o
// final da chave de 44 dígitos em numero_provedor).
const NUMEROS_ONR = ['24694', '24696', '24699']
const isOperacaoNaoRealizada = (inv: InvoiceModel): boolean =>
  NUMEROS_ONR.includes(String(inv.numero_nfe_oficial || '').trim())

const OBS_ONR =
  'Operação Não Realizada — manifestação do destinatário; cancelamento extemporâneo pendente na SEFAZ/SIPET-SP.'

const nomeCliente = (inv: InvoiceModel): string => {
  const c = inv.expand?.cliente as
    | { nome_razao_social?: string; nome_fantasia?: string; nome?: string }
    | undefined
  return c?.nome_razao_social || c?.nome_fantasia || c?.nome || inv.cliente || ''
}

// DATA OFICIAL do documento fiscal (v0.0.995): o campo data_emissao é
// pré-gravado ANTES da autorização no provedor e não é a data do documento.
// Ordem de prioridade:
// (a) AAMM derivado da CHAVE DE ACESSO + dia do created do record —
//     NFS-e Nacional (50 dígitos): AAMM nas posições 37–40;
//     NF-e (44 dígitos): AAMM nas posições 3–6;
//     a chave pode estar em chave_acesso_nfse ou embutida na url_provedor;
// (b) fallback: created do record (data de criação/autorização);
// (c) último recurso (record sem created): data_emissao.
const aammDaChave = (chave: string, offset: number): string => {
  const digitos = String(chave || '').replace(/\D/g, '')
  if (digitos.length < offset + 4) return ''
  const aamm = digitos.slice(offset, offset + 4)
  if (!/^\d{4}$/.test(aamm)) return ''
  const mm = parseInt(aamm.slice(2, 4), 10)
  if (mm < 1 || mm > 12) return ''
  return `${2000 + parseInt(aamm.slice(0, 2), 10)}-${String(mm).padStart(2, '0')}`
}

const chaveDeProvedor = (url: string): string => {
  if (!url) return ''
  const m = url.match(/(\d{44,50})/)
  return m ? m[1] : ''
}

const dataOficial = (inv: InvoiceModel): string => {
  const extra = inv as InvoiceModel & {
    chave_acesso_nfse?: string
    url_provedor?: string
  }
  const chave =
    String(extra.chave_acesso_nfse || '').trim() ||
    chaveDeProvedor(String(extra.url_provedor || ''))
  // O offset depende do COMPRIMENTO da chave: NFS-e Nacional (50 dígitos) tem o
  // AAMM nas posições 37–40; NF-e (44 dígitos), nas posições 3–6. Testar o
  // offset 36 NUMA CHAVE DE 44 lê dígitos do campo cNF e pode devolver um AAMM
  // FALSO com mês válido (ex.: MEDCOF 24699 lida como 2026-02 e cortada da
  // pasta de novembro — bug v0.0.1012). Por isso a ordem é escolhida pelo
  // tamanho, com fallback à outra posição só se a primeira não casar.
  const mesChave =
    chave.replace(/\D/g, '').length >= 50
      ? aammDaChave(chave, 36) || aammDaChave(chave, 2) // NFS-e Nacional
      : aammDaChave(chave, 2) || aammDaChave(chave, 36) // NF-e 44 dígitos
  const base = String(inv.created || inv.updated || '').slice(0, 10)
  if (!base) return String(inv.data_emissao || '').slice(0, 10)
  // Mês/ano vêm da chave oficial; o dia, do created do record.
  if (mesChave && mesChave !== base.slice(0, 7)) {
    return `${mesChave}-${base.slice(8, 10)}`
  }
  return base
}

const mapRow = (inv: InvoiceModel): NotaContabilRow => {
  const onr = isOperacaoNaoRealizada(inv)
  return {
    id: inv.id,
    numero_nota: numeroOficial(inv),
    valor_total: Number(inv.valor || 0),
    cliente: nomeCliente(inv) || 'Cliente não identificado',
    data_emissao: dataOficial(inv),
    tipo: inv.tipo === 'produto' ? 'produto' : 'servico',
    cancelada: notasCanceladas(inv),
    motivo: onr ? OBS_ONR : motivoCancelamento(inv),
    numero_fatura: String(inv.numero || ''),
    substitutiva: Boolean(inv.substitutiva),
    origem: 'sistema',
    operacaoNaoRealizada: onr,
  }
}

// Ordenação crescente pelo NÚMERO DA NOTA (001, 002, 010, 033...).
const ordenar = (a: NotaContabilRow, b: NotaContabilRow): number => {
  const na = parseInt(a.numero_nota, 10)
  const nb = parseInt(b.numero_nota, 10)
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb
  return a.numero_nota.localeCompare(b.numero_nota, 'pt-BR', { numeric: true })
}

// Situação exibida na pasta (v0.0.1015): 'autorizada' (nota emitida no sistema),
// 'manual' (lançamento fora do sistema — indicação âmbar) e 'cancelada' (não soma).
export type SituacaoNota = 'autorizada' | 'manual' | 'cancelada'
export const situacaoDaNota = (r: NotaContabilRow): SituacaoNota =>
  r.cancelada ? 'cancelada' : r.origem === 'manual' ? 'manual' : 'autorizada'

/**
 * Lista ÚNICA "compõem faturamento" (v0.0.1015): notas autorizadas do sistema +
 * lançamentos manuais numa só sequência NUMÉRICA crescente pelo nº da nota —
 * todas SOMAM ao total. Canceladas e ONR ficam de fora (campos próprios).
 */
export const comporFaturamento = (periodo: NotasDoPeriodo): NotaContabilRow[] =>
  [...(periodo.vivas || []), ...(periodo.manuais || [])].sort(ordenar)

/**
 * Lê AO VIVO as notas emitidas da JANELA de competências (mês da DATA OFICIAL)
 * direto de `invoices`, numa única consulta — sem cache intermediário.
 * A consulta cobre data_emissao E created (a data oficial pode divergir do
 * data_emissao pré-gravado); a competência de cada linha é conferida na data
 * OFICIAL mapeada. Chamado a cada abertura da página/modal, troca de período
 * ou Atualizar.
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

  const dataInicioIso = `${competenciaInicio}-01 00:00:00.000Z`
  const dataFimIso = `${competenciaFim}-${String(ultimoDia).padStart(2, '0')} 23:59:59.999Z`

  let registros: InvoiceModel[] = []
  try {
    // Sem filtro de status na query: canceladas também vêm, para a seção própria.
    // Rascunhos, recebíveis, sem-número-oficial e a fatura-mãe bipartida são
    // cortados no notaExiste.
    registros = (await pb
      .collection('invoices')
      .getFullList({
        filter: `(data_emissao >= "${dataInicioIso}" && data_emissao <= "${dataFimIso}") || (created >= "${dataInicioIso}" && created <= "${dataFimIso}")`,
        sort: '-data_emissao,-created',
        expand: 'cliente',
      })
      .catch(() => [])) as unknown as InvoiceModel[]
  } catch {
    // Sem acesso/erro de rede: janela volta vazia em vez de quebrar a tela.
    return []
  }

  return registros
    .filter((inv) => notaExiste(inv) && !isRejeitada(inv))
    .map(mapRow)
    .filter((r) => {
      // Competência = mês da DATA OFICIAL (decisão do usuário), conferida na
      // linha mapeada — nunca pelo data_emissao pré-gravado.
      const mes = r.data_emissao.slice(0, 7)
      return Boolean(r.data_emissao) && mes >= competenciaInicio && mes <= competenciaFim
    })
    .sort(ordenar)
}

/**
 * Lançamento AUTOMÁTICO de emissão (hook lib_accounting_rule.js) = único que
 * NÃO é manual. Tudo o que não é 'sistema' — manual, drive_import e os
 * lançamentos antigos criados antes do campo existir (origem vazia) — é
 * lançamento manual do usuário e pertence à seção âmbar da pasta.
 * Mesmo critério de isLancamentoNotaFiscal (contabCanceladasService).
 */
export const isLancamentoSistema = (l: { origem_lancamento?: string }): boolean =>
  (l.origem_lancamento || 'manual') === 'sistema'

const mapManualRow = (r: AccountingInvoiceModel): NotaContabilRow => ({
  id: `man-${r.id}`,
  numero_nota: String(r.numero_nota || 'S/N'),
  valor_total: Number(r.valor_total || 0),
  cliente: r.cliente || 'Cliente não informado',
  data_emissao: String(r.data_emissao || '').slice(0, 10),
  tipo: r.tipo === 'produto' ? 'produto' : 'servico',
  cancelada: false,
  motivo: '',
  numero_fatura: '',
  substitutiva: false,
  origem: 'manual',
})

/**
 * Lê AO VIVO os lançamentos manuais da janela de competências em
 * accounting_invoices — a seção âmbar da pasta (001–006, 35, 37 e também os
 * importados do Google Drive: NFS-e 1571/1572..., NF-e 24679...).
 *
 * RAIZ do bug "manuais sumiram de outubro pra trás" (v0.0.996): o filtro
 * antigo era origem_lancamento='manual' — mas as manuais das competências
 * antigas foram criadas ANTES do campo existir (origem vazia) ou pelo botão
 * "Importar do Drive" (origem='drive_import'). Excluí-las apagava lançamentos
 * reais. Lançamento manual de verdade = TUDO que NÃO é lançamento automático
 * de emissão (origem_lancamento='sistema'); cancelado segue fora (não soma).
 * Idempotência/dedupe do sistema não se afeta: o hook grava 'sistema'.
 */
const carregarManuaisDaJanela = async (
  competenciaInicio: string,
  competenciaFim: string,
): Promise<NotaContabilRow[]> => {
  if (!competenciaInicio || !competenciaFim) return []
  if (!/^\d{4}-\d{2}$/.test(competenciaInicio) || !/^\d{4}-\d{2}$/.test(competenciaFim)) return []
  if (competenciaFim < competenciaInicio) return []

  try {
    const registros = (await pb
      .collection('accounting_invoices')
      .getFullList({
        filter: `competencia >= "${competenciaInicio}" && competencia <= "${competenciaFim}" && (origem_lancamento = "" || origem_lancamento != "sistema") && status_lancamento != "cancelado"`,
        sort: '-data_emissao,-created',
      })
      .catch(() => [])) as unknown as AccountingInvoiceModel[]
    return registros.map(mapManualRow).sort(ordenar)
  } catch {
    return []
  }
}

/**
 * Lançamentos CANCELADOS da janela (status_lancamento='cancelado') em
 * accounting_invoices — v0.0.1012, apontamento do usuário: "as demais notas
 * canceladas de novembro voltam a aparecer". A seção de canceladas escondia
 * esses registros: o carregador de manuais os excluía do campo `manuais` e
 * nada mais os exibia. Qualquer origem entra (sistema, manual, drive_import,
 * vazia) — cancelado não soma em nenhuma hipótese; é exibido riscado, em
 * campo próprio, sem sair do banco.
 */
const carregarCanceladosDaJanela = async (
  competenciaInicio: string,
  competenciaFim: string,
): Promise<NotaContabilRow[]> => {
  if (!competenciaInicio || !competenciaFim) return []
  if (!/^\d{4}-\d{2}$/.test(competenciaInicio) || !/^\d{4}-\d{2}$/.test(competenciaFim)) return []
  if (competenciaFim < competenciaInicio) return []

  try {
    const registros = (await pb
      .collection('accounting_invoices')
      .getFullList({
        filter: `competencia >= "${competenciaInicio}" && competencia <= "${competenciaFim}" && status_lancamento = "cancelado"`,
        sort: '-data_emissao,-created',
      })
      .catch(() => [])) as unknown as AccountingInvoiceModel[]
    return registros
      .map((r) => ({
        ...mapManualRow(r),
        cancelada: true,
        motivo: String(r.observacao || '').trim() || 'Lançamento cancelado',
      }))
      .sort(ordenar)
  } catch {
    return []
  }
}

/**
 * Notas (vivas e canceladas) e lançamentos manuais de um intervalo de
 * competências AAAA-MM, inclusive extremos. Fonte direta da página da pasta.
 * Manuais ficam no campo próprio `manuais` — nunca somam aos totais das notas.
 * Canceladas = notas canceladas (coleção invoices) + lançamentos cancelados
 * (accounting_invoices, status_lancamento='cancelado', v0.0.1012); dedupe por
 * nº da nota — quando o mesmo número vem das duas fontes, fica só a linha da
 * nota fiscal. ONR não repete aqui (campo próprio).
 */
export async function carregarNotasDoPeriodo(
  competenciaInicio: string,
  competenciaFim: string,
): Promise<NotasDoPeriodo> {
  const [doJanela, manuais, canceladosLanc] = await Promise.all([
    carregarPorJanela(competenciaInicio, competenciaFim),
    carregarManuaisDaJanela(competenciaInicio, competenciaFim),
    carregarCanceladosDaJanela(competenciaInicio, competenciaFim),
  ])
  const canceladas = [
    ...doJanela.filter((r) => r.cancelada && !r.operacaoNaoRealizada),
    ...canceladosLanc,
  ]
    .filter(
      (r, i, arr) => !r.numero_nota || arr.findIndex((x) => x.numero_nota === r.numero_nota) === i,
    )
    .sort(ordenar)
  return {
    competenciaInicio,
    competenciaFim,
    vivas: doJanela.filter((r) => !r.cancelada && !r.operacaoNaoRealizada),
    canceladas,
    operacaoNaoRealizada: doJanela.filter((r) => r.operacaoNaoRealizada),
    manuais,
  }
}

/**
 * Lê AO VIVO as notas emitidas da competência (mês da data oficial) direto de
 * `invoices` + os lançamentos manuais daquele mês. Chamado a cada abertura do
 * modal — nenhum cache intermediário.
 */
export async function carregarNotasDaCompetencia(competencia: string): Promise<PastaMensalNotas> {
  const vazia: PastaMensalNotas = {
    competencia,
    servicosVivas: [],
    produtosVivas: [],
    canceladas: [],
    operacaoNaoRealizada: [],
    manuais: [],
    totalServicos: 0,
    totalProdutos: 0,
    totalGeral: 0,
  }
  if (!competencia || !/^\d{4}-\d{2}$/.test(competencia)) return vazia

  const doMes = await carregarNotasDoPeriodo(competencia, competencia)

  // Total do mês = autorizadas + manuais (lista única que compõe faturamento)
  const faturamento = comporFaturamento(doMes)
  const servicosVivas = faturamento.filter((r) => r.tipo === 'servico')
  const produtosVivas = faturamento.filter((r) => r.tipo === 'produto')
  const totalServicos = servicosVivas.reduce((acc, r) => acc + (r.valor_total || 0), 0)
  const totalProdutos = produtosVivas.reduce((acc, r) => acc + (r.valor_total || 0), 0)

  return {
    competencia,
    servicosVivas,
    produtosVivas,
    canceladas: doMes.canceladas,
    operacaoNaoRealizada: doMes.operacaoNaoRealizada,
    manuais: doMes.manuais,
    totalServicos,
    totalProdutos,
    totalGeral: totalServicos + totalProdutos,
  }
}
