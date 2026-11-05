import pb from '@/lib/pocketbase/client'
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

export interface ProcessedInvoiceItem {
  id: string
  numero: string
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
   * Lista todos os lançamentos ordenados por data_emissao desc
   */
  async listAll(options?: {
    competencia?: string
    tipo?: AccountingInvoiceTipo
    dataInicio?: string
    dataFim?: string
  }): Promise<AccountingInvoiceModel[]> {
    const filters: string[] = []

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

    return await pb.collection(COLLECTION_NAME).getFullList<AccountingInvoiceModel>({
      filter,
      sort: '-data_emissao,-created',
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
   * Consulta notas fiscais processadas/emitidas pelo sistema em um determinado mês de competência (YYYY-MM).
   * Busca registros na coleção 'invoices' emitidas pelo sistema (status != 'Rascunho' e tipo_documento_financeiro != 'recebivel').
   * Apenas leitura. Não altera nenhuma fatura.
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
      // Filtra faturas no período de emissão, excluindo rascunhos e recebíveis secundários
      const filter = `data_emissao >= "${dataInicioIso}" && data_emissao <= "${dataFimIso}" && status != "Rascunho" && tipo_documento_financeiro != "recebivel"`

      const records = await pb.collection('invoices').getFullList<any>({
        filter,
        sort: '-data_emissao,-created',
        expand: 'cliente,link_proposta,link_os',
      })

      return records.map((rec) => {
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

        // Número legível de exibição
        const numOficial = rec.numero_nfe_oficial || ''
        const numRps = rec.numero_rps || ''
        const numProv = rec.numero_provedor || ''

        return {
          id: rec.id,
          numero: rec.numero || 'REC-S/N',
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
      const inMonth = invoices.filter((inv) => inv.competencia === m.competencia)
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
