import pb from '@/lib/pocketbase/client'
import { isLancamentoNotaFiscal } from '@/services/contabCanceladasService'
import type {
  AccountingInvoiceModel,
  AccountingInvoiceInput,
  AccountingInvoiceTipo,
} from '@/types/erp'

const COLLECTION_NAME = 'accounting_invoices'

export interface MonthSummary {
  competencia: string // YYYY-MM
  label: string // Ex: Janeiro/2026
  mes: number // 1..12
  ano: number
  totalProdutos: number
  totalServicos: number
  totalGeral: number
  quantidadeNotas: number
  semLancamento: boolean
}

/**
 * Formata o número oficial da NFS-e com zeros à esquerda até 3 dígitos (24 → 024).
 * Retorna '' quando o valor não é um número positivo (não inventa número).
 */
export function formatarNumeroNfse(valor: unknown): string {
  const txt = String(valor ?? '').trim()
  if (!/^\d+$/.test(txt) || Number(txt) <= 0) return ''
  return txt.padStart(3, '0')
}

/**
 * Chave numérica do número da NOTA para a ordenação da pasta mensal
 * ("ordem numérica do menor para o maior"): "001"→1, "010"→10, "33"→33.
 * Números sem dígitos (S/N, texto) ficam por último e empatados entre si.
 */
export function chaveNumericaNota(txt: unknown): number {
  const m = String(txt ?? '')
    .trim()
    .match(/(\d+)\s*$/)
  return m ? parseInt(m[1], 10) : Number.MAX_SAFE_INTEGER
}

/**
 * Ordena a pasta mensal de notas emitidas NUMERICAMENTE pelo número da nota
 * (crescente: 001, 002, 010, 033...), serviço e produto pelo mesmo critério —
 * pedido do usuário. Empate numérico (ou número ausente) cai para a data de
 * emissão mais recente e, por fim, sistema antes de manual.
 */
export function ordenarNotasPorNumeroCrescente(
  items: ProcessedInvoiceItem[],
): ProcessedInvoiceItem[] {
  return [...items].sort((a, b) => {
    const na = chaveNumericaNota(a.numero)
    const nb = chaveNumericaNota(b.numero)
    if (na !== nb) return na - nb
    const dateA = a.dataEmissao || ''
    const dateB = b.dataEmissao || ''
    if (dateA !== dateB) return dateB.localeCompare(dateA)
    if (a.origem !== b.origem) return a.origem === 'sistema' ? -1 : 1
    return a.numero.localeCompare(b.numero)
  })
}

export interface ProcessedInvoiceItem {
  id: string
  origem: 'sistema' | 'manual'
  numero: string
  /** Número oficial da NFS-e (numero_nfse) já formatado com 3 dígitos (ex.: 024). */
  numeroNfse?: string
  /** NFS-e de serviço do sistema sem número oficial preenchido. */
  semNumeroNfse?: boolean
  numeroOficial?: string
  numeroProvedor?: string
  numeroRps?: string
  tipo: 'produto' | 'servico'
  tipoLabel: string
  clienteNome: string
  clienteCnpjCpf?: string
  valor: number
  valorProdutos?: number
  valorServicos?: number
  dataEmissao?: string
  status: string
  provedor?: string
  urlProvedor?: string
  observacoes?: string
  linkOs?: string
  linkProposta?: string
  notaDivisao?: string
}

export const accountingService = {
  /**
   * Lista todos os lançamentos ordenados por data_emissao desc.
   * Lançamentos com status_lancamento='cancelado' (nota cancelada — regra
   * automática v0.0.663) ficam FORA da lista: não somam ao faturamento.
   */
  async listAll(options?: {
    competencia?: string
    tipo?: AccountingInvoiceTipo
    dataInicio?: string
    dataFim?: string
  }): Promise<AccountingInvoiceModel[]> {
    const filters: string[] = ['(status_lancamento != "cancelado")']

    if (options?.competencia) {
      filters.push(`competencia = "${options.competencia}"`)
    }
    if (options?.tipo) {
      filters.push(`tipo = "${options.tipo}"`)
    }
    if (options?.dataInicio) {
      filters.push(`data_emissao >= "${options.dataInicio} 00:00:00"`)
    }
    if (options?.dataFim) {
      filters.push(`data_emissao <= "${options.dataFim} 23:59:59"`)
    }

    const filter = filters.length > 0 ? filters.join(' && ') : ''

    const registros = await pb.collection(COLLECTION_NAME).getFullList<AccountingInvoiceModel>({
      filter,
      sort: '-data_emissao,-created',
    })
    // Ordenação ÚNICA e NUMÉRICA pelo nº da nota (001, 002, ..., 35, 37 —
    // pedido do usuário, v0.0.1014): sem fatiamento por data/tipo. A lista do
    // PocketBase vem por data desc; quem consome (modal mensal da pasta,
    // Card 2) recebe aqui a sequência única das manuais.
    return registros.sort((a, b) => {
      const na = chaveNumericaNota(a.numero_nota)
      const nb = chaveNumericaNota(b.numero_nota)
      if (na !== nb) return na - nb
      return String(a.numero_nota || '').localeCompare(String(b.numero_nota || ''), 'pt-BR', {
        numeric: true,
      })
    })
  },

  /**
   * Cria um novo lançamento de nota emitida
   */
  async create(input: AccountingInvoiceInput): Promise<AccountingInvoiceModel> {
    const payload = {
      ...input,
      valor_total: Number(input.valor_total) || 0,
      cliente: input.cliente?.trim() || '',
      observacao: input.observacao?.trim() || '',
      // Regra v0.0.973: lançamento manual da tela nasce SEMPRE com origem e
      // status preenchidos (nunca vazio — o vazio fez a migração de dedupe
      // v0.0.972 ser no-op e a duplicidade da nota 33 passar desapercebida).
      origem_lancamento: input.origem_lancamento || 'manual',
      status_lancamento: input.status_lancamento || 'ativo',
    }
    return await pb.collection(COLLECTION_NAME).create<AccountingInvoiceModel>(payload)
  },

  /**
   * Atualiza um lançamento existente
   */
  async update(
    id: string,
    input: Partial<AccountingInvoiceInput>,
  ): Promise<AccountingInvoiceModel> {
    const payload: Record<string, any> = { ...input }
    if (payload.valor_total !== undefined) {
      payload.valor_total = Number(payload.valor_total) || 0
    }
    if (payload.cliente !== undefined) {
      payload.cliente = payload.cliente ? payload.cliente.trim() : ''
    }
    if (payload.observacao !== undefined) {
      payload.observacao = payload.observacao ? payload.observacao.trim() : ''
    }
    return await pb.collection(COLLECTION_NAME).update<AccountingInvoiceModel>(id, payload)
  },

  /**
   * Exclui um lançamento com confirmação
   */
  async delete(id: string): Promise<boolean> {
    return await pb.collection(COLLECTION_NAME).delete(id)
  },

  /**
   * Consulta notas fiscais e lançamentos de um determinado mês de competência (YYYY-MM).
   * Junta TANTO as notas fiscais emitidas pelo sistema (coleção 'invoices', status != 'Rascunho',
   * com transmissão real ao provedor — numero_provedor preenchido, o mesmo critério do hook
   * lib_accounting_rule para lançamento automático) QUANTO os lançamentos manuais daquele mês
   * (coleção 'accounting_invoices'). Faturas comerciais REC (sem emissão fiscal) NÃO entram.
   * Ordena por data_emissao desc e marca a origem: 'sistema' ou 'manual'.
   * Apenas leitura. Não altera nenhuma fatura nem lançamento.
   */
  async listProcessedInvoicesForMonth(competencia: string): Promise<ProcessedInvoiceItem[]> {
    if (!competencia || !/^\d{4}-\d{2}$/.test(competencia)) {
      return []
    }

    const [anoStr, mesStr] = competencia.split('-')
    const ano = parseInt(anoStr, 10)
    const mes = parseInt(mesStr, 10)
    const ultimoDia = new Date(ano, mes, 0).getDate()

    const dataInicioIso = `${competencia}-01 00:00:00.000Z`
    const dataFimIso = `${competencia}-${String(ultimoDia).padStart(2, '0')} 23:59:59.999Z`

    try {
      // 1. Busca notas FISCAIS do sistema na coleção 'invoices'.
      //    numero_provedor preenchido = documento transmitido ao provedor (NF-e/NFS-e real).
      //    Faturas comerciais REC sem emissão fiscal ficam de fora (mesma guarda do hook
      //    lib_accounting_rule.js, que só lança na Contabilidade com numero_provedor).
      //    Pedidos do usuário (v0.0.984): a pasta mensal mostra SOMENTE notas
      //    fiscais — notas CANCELADAS não entram (ficam na visão de cancelados
      //    da página, seção própria); e o número exibido jamais volta a ser a
      //    fatura REC-xxxx quando falta o oficial (cai para o provedor).
      const invoiceFilter =
        `data_emissao >= "${dataInicioIso}" && data_emissao <= "${dataFimIso}" && ` +
        `status != "Rascunho" && status != "Cancelada" && numero_provedor != "" && ` +
        `tipo_documento_financeiro != "recebivel"`
      // v0.0.985: fatura-mãe bipartida (nota_divisao = 'mae') NUNCA é nota
      // fiscal — é o agregador da família (ex.: REC-087 = NF-e 246707 +
      // NFS-e 55, ambas canceladas, soma 44.458,33). As NOTAS são as filhas
      // (desdobrada_produto / desdobrada_servico), que carregam o número
      // oficial e o valor de cada documento. Sem este corte, a mãe cancelada
      // (status 'Emitida', numero_provedor preenchido) passava no filtro
      // acima e o valor somado 44.458,33 aparecia na pasta de novembro — e
      // mães ativas (REC-020/053) duplicavam as notas das filhas.
      const [systemRecordsRaw, manualRecords] = await Promise.all([
        pb
          .collection('invoices')
          .getFullList<any>({
            filter: invoiceFilter,
            sort: '-data_emissao,-created',
            expand: 'cliente,link_proposta,link_os',
          })
          .catch((err) => {
            console.error(`Erro ao buscar faturas do sistema para ${competencia}:`, err)
            return [] as any[]
          }),
        this.listAll({ competencia }).catch((err) => {
          console.error(`Erro ao buscar lançamentos manuais para ${competencia}:`, err)
          return [] as AccountingInvoiceModel[]
        }),
      ])

      // v0.0.985 (filtro na RAIZ da pasta mensal — listagem, totais do modal e
      // agregações ficam coerentes):
      // 1) Fatura cujo LANÇAMENTO CONTÁBIL está status_lancamento='cancelado'
      //    não aparece: o banco contábil é a fonte da verdade da pasta (ex.:
      //    fatura-mãe REC-087, status 'Emitida' com valor somado 44.458,33 =
      //    NF-e 246707 + NFS-e 55 canceladas — saía na pasta de novembro mesmo
      //    com os lançamentos cancelados).
      // 2) Fatura-mãe bipartida (nota_divisao='mae') que tem filhas na própria
      //    busca fica fora: é só agregador da família — as NOTAS são as filhas
      //    (desdobrada_produto / desdobrada_servico), que carregam número
      //    oficial e valor de cada documento (ex.: REC-020/REC-053, exibidas
      //    por NF-e 246701/246704 e NFS-e 9/28). Mãe SEM filha visível (família
      //    não bipartida) continua entrando — ela é a portadora da nota.
      const lancCancelados = new Set<string>()
      try {
        const lancs = await pb.collection('accounting_invoices').getFullList<{
          invoice_id?: string
          status_lancamento?: string
        }>({ filter: `competencia = "${competencia}"` })
        lancs.forEach((l) => {
          if (l.invoice_id && (l.status_lancamento || '') === 'cancelado') {
            lancCancelados.add(l.invoice_id)
          }
        })
      } catch (err) {
        console.error(`Erro ao carregar lançamentos contábeis de ${competencia}:`, err)
      }
      const rawRecords = systemRecordsRaw as any[]
      const maesComFilhaVisivel = new Set<string>()
      rawRecords.forEach((rec) => {
        if (rec.fatura_pai) maesComFilhaVisivel.add(rec.fatura_pai)
      })
      const systemRecords = rawRecords.filter(
        (rec) =>
          !lancCancelados.has(rec.id) &&
          !((rec.nota_divisao || '') === 'mae' && maesComFilhaVisivel.has(rec.id)),
      )

      const systemItems: ProcessedInvoiceItem[] = systemRecords.map((rec) => {
        const clienteObj = rec.expand?.cliente
        const clienteNome =
          clienteObj?.nome_razao_social ||
          clienteObj?.nome_fantasia ||
          clienteObj?.nome ||
          rec.cliente ||
          'Cliente não identificado'
        const clienteCnpjCpf = clienteObj?.cpf_cnpj || clienteObj?.cnpj || clienteObj?.cpf || ''

        const tipoNorm: 'produto' | 'servico' = rec.tipo === 'produto' ? 'produto' : 'servico'
        const tipoLabel = tipoNorm === 'produto' ? 'NF-e Materiais' : 'NFS-e Serviços'

        const numOficial = rec.numero_nfe_oficial || ''
        const numRps = rec.numero_rps || ''
        const numProv = rec.numero_provedor || ''
        // NFS-e de serviço: número oficial vem de numero_nfse (não do RPS/DPS)
        const numNfse = tipoNorm === 'servico' ? formatarNumeroNfse(rec.numero_nfse) : ''

        return {
          id: rec.id,
          origem: 'sistema',
          numeroNfse: numNfse || undefined,
          semNumeroNfse: tipoNorm === 'servico' && !numNfse,
          // Número da NOTA FISCAL (pedido do usuário: TUDO classificado pelo
          // número da nota, sem mistura com DPS): oficial da NF-e/NFS-e
          // Nacional; senão o nº do provedor. O nº da fatura (REC-xxxx) NUNCA
          // vira o número exibido (v0.0.984: pedido do usuário — pasta mensal
          // só mostra notas fiscais; fatura sem nota não entra no filtro
          // acima, e aqui não há mais fallback para rec.numero).
          // numero_rps (DPS) NUNCA vira o número principal: segue disponível
          // só como numeroRps.
          numero: numNfse || numOficial || numProv || 'S/N',
          numeroOficial: numOficial,
          numeroProvedor: numProv,
          numeroRps: numRps,
          tipo: tipoNorm,
          tipoLabel,
          clienteNome,
          clienteCnpjCpf,
          valor: Number(rec.valor) || 0,
          valorProdutos: rec.valor_produtos !== undefined ? Number(rec.valor_produtos) : undefined,
          valorServicos: rec.valor_servicos !== undefined ? Number(rec.valor_servicos) : undefined,
          dataEmissao: rec.data_emissao ? rec.data_emissao.split(' ')[0].split('T')[0] : '',
          status: rec.status || 'Emitida',
          provedor: rec.provedor || '',
          urlProvedor: rec.url_provedor || '',
          observacoes: rec.observacoes || '',
          linkOs: rec.link_os || '',
          linkProposta: rec.link_proposta || '',
          notaDivisao: rec.nota_divisao || '',
        }
      })

      const manualItems: ProcessedInvoiceItem[] = manualRecords.map((rec) => {
        const tipoNorm: 'produto' | 'servico' = rec.tipo === 'produto' ? 'produto' : 'servico'
        const tipoLabel = tipoNorm === 'produto' ? 'NF-e Materiais' : 'NFS-e Serviços'
        const dataEmissao = rec.data_emissao ? rec.data_emissao.split(' ')[0].split('T')[0] : ''

        return {
          id: rec.id,
          origem: 'manual',
          numero: rec.numero_nota ? `NF ${rec.numero_nota}` : 'S/N',
          tipo: tipoNorm,
          tipoLabel,
          clienteNome: rec.cliente || 'Cliente não informado',
          valor: Number(rec.valor_total) || 0,
          valorProdutos: tipoNorm === 'produto' ? Number(rec.valor_total) || 0 : undefined,
          valorServicos: tipoNorm === 'servico' ? Number(rec.valor_total) || 0 : undefined,
          dataEmissao,
          status: 'Lançamento Manual',
          observacoes: rec.observacao || '',
        }
      })

      // Junta as duas listas e ordena NUMERICAMENTE pelo número da nota
      // (crescente 001, 002, 010, 033... — pedido do usuário para a pasta mensal)
      const combined = [...systemItems, ...manualItems]
      return ordenarNotasPorNumeroCrescente(combined)
    } catch (err) {
      console.error(`Erro ao buscar notas processadas do mês ${competencia}:`, err)
      return []
    }
  },

  /**
   * Helper para formatar moeda pt-BR
   */
  formatBRL(val: number): string {
    return (val || 0).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: 2,
    })
  },

  /**
   * Nomes dos meses em português
   */
  monthNames: [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro',
  ],

  /**
   * Gera a lista de competências YYYY-MM para um ano específico
   */
  getMonthsForYear(
    ano: number,
  ): { competencia: string; label: string; mes: number; ano: number }[] {
    return Array.from({ length: 12 }, (_, i) => {
      const mes = i + 1
      const mesStr = String(mes).padStart(2, '0')
      return {
        competencia: `${ano}-${mesStr}`,
        label: `${this.monthNames[i]}/${ano}`,
        mes,
        ano,
      }
    })
  },

  /**
   * Gera os últimos N meses (default: 12) terminando em um determinado mês/ano
   */
  getLast12Months(
    anoRef: number,
    mesRef: number,
  ): { competencia: string; label: string; mes: number; ano: number }[] {
    const list: { competencia: string; label: string; mes: number; ano: number }[] = []
    let currAno = anoRef
    let currMes = mesRef

    for (let i = 0; i < 12; i++) {
      const mesStr = String(currMes).padStart(2, '0')
      list.unshift({
        competencia: `${currAno}-${mesStr}`,
        label: `${this.monthNames[currMes - 1]}/${currAno}`,
        mes: currMes,
        ano: currAno,
      })
      currMes--
      if (currMes === 0) {
        currMes = 12
        currAno--
      }
    }

    return list
  },

  /**
   * Consolida faturamento por mês para uma lista de competências
   */
  buildMonthlySummaries(
    months: { competencia: string; label: string; mes: number; ano: number }[],
    invoices: AccountingInvoiceModel[],
  ): MonthSummary[] {
    return months.map((m) => {
      // Lançamentos cancelados (nota cancelada) NÃO somam ao faturamento;
      // lançamentos-sistema com numero_nota de fatura (REC-xxxx) também não —
      // são faturas comerciais, não notas fiscais.
      const ativos = invoices.filter(
        (inv) =>
          (inv as { status_lancamento?: string }).status_lancamento !== 'cancelado' &&
          isLancamentoNotaFiscal(inv),
      )
      const inMonth = ativos.filter((inv) => inv.competencia === m.competencia)
      const totalProdutos = inMonth
        .filter((inv) => inv.tipo === 'produto')
        .reduce((acc, inv) => acc + (Number(inv.valor_total) || 0), 0)
      const totalServicos = inMonth
        .filter((inv) => inv.tipo === 'servico')
        .reduce((acc, inv) => acc + (Number(inv.valor_total) || 0), 0)
      const totalGeral = totalProdutos + totalServicos

      return {
        competencia: m.competencia,
        label: m.label,
        mes: m.mes,
        ano: m.ano,
        totalProdutos,
        totalServicos,
        totalGeral,
        quantidadeNotas: inMonth.length,
        semLancamento: inMonth.length === 0,
      }
    })
  },
}
