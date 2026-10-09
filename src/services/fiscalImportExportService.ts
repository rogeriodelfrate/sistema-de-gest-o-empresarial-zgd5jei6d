import pb from '@/lib/pocketbase/client'
import { ProductModel } from '@/types/erp'
import {
  buildCsv,
  downloadFile,
  parseCsv,
  parseXmlSpreadsheet,
  parseXlsxWorkbook,
  SheetData,
} from '@/lib/csvHelper'

export interface FiscalServiceRow {
  codigo: string
  descricao: string
  grupo: string
  codigo_prefeitura: string
  codigo_lc: string
  complemento: string
  cnae: string
  nao_faturavel: string // "SIM" ou "NÃO"
}

export interface UnclassifiedServiceItem {
  id: string
  codigo: string
  nome: string
  grupoNome?: string
}

export interface ImportClassificationResult {
  totalProcessed: number
  updatedCount: number
  markedNonBillableCount: number
  notFoundCodes: string[]
  ignoredCount: number
  errors: string[]
  processedSheetName?: string
  details: {
    codigo: string
    nome: string
    action: 'updated' | 'marked_non_billable' | 'not_found' | 'skipped'
    changes?: Record<string, string | boolean>
  }[]
  unclassifiedItems: UnclassifiedServiceItem[]
}

/**
 * Normaliza cabeçalhos removendo acentos, espaços extras, hífens e convertendo para minúsculas
 */
export function normalizeHeader(h: string): string {
  return (h || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim()
}

/**
 * Normaliza códigos fiscais: remove espaços e aceita formatação com ou sem pontuação.
 * Célula com valor "0" (zero) é tratada como vazia/não informada.
 */
export function normalizeCodeValue(val: string | null | undefined): string {
  if (val === null || val === undefined) return ''
  const trimmed = String(val).trim()
  if (trimmed === '0' || trimmed === '0.0' || trimmed === '0,0' || trimmed === '00') {
    return ''
  }
  return trimmed
}

/**
 * Verifica se um valor digitado significa "Não faturável" / "Uso interno"
 */
export function isNonBillableValue(val: string | null | undefined): boolean {
  if (!val) return false
  const s = String(val)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()

  if (s === 'nao' || s === 'n' || s === 'no' || s === 'false' || s === '0') {
    return false
  }

  return (
    s === 'sim' ||
    s === 's' ||
    s === 'yes' ||
    s === 'y' ||
    s === '1' ||
    s === 'true' ||
    s.includes('nao faturavel') ||
    s.includes('uso interno') ||
    s.includes('custo interno') ||
    s.includes('interno')
  )
}

/**
 * Identifica se um serviço tem classificação fiscal incompleta:
 * Considera incompleto se:
 * - Não for marcado como não faturável (nao_faturavel !== true) E
 * - (lc116 está vazio OU codigo_municipal está vazio)
 */
export function isServiceFiscalIncomplete(p: ProductModel): boolean {
  if (p.tipo !== 'Serviço') return false
  if (p.nao_faturavel) return false

  const lc = (p.lc116 || '').trim()
  const codMun = (p.codigo_municipal || '').trim()

  return lc === '' || codMun === ''
}

/**
 * Exporta a planilha com serviços sem classificação completa
 */
export function exportIncompleteServicesCsv(services: ProductModel[]) {
  const incomplete = services.filter(isServiceFiscalIncomplete)

  const headers = [
    'Código',
    'Descrição',
    'Grupo',
    'Código da Prefeitura',
    'Código LC',
    'Complemento',
    'CNAE',
    'Não Faturável',
  ]

  const rows = incomplete.map((s) => {
    const grupoNome = s.expand?.grupo?.nome || ''
    return [
      s.codigo,
      s.nome,
      grupoNome,
      '', // Código da Prefeitura - VAZIO para o usuário preencher
      '', // Código LC - VAZIO para o usuário preencher
      '', // Complemento - VAZIO para o usuário preencher
      '', // CNAE - VAZIO para o usuário preencher
      'NÃO', // Não Faturável (opcional preencher SIM ou NÃO)
    ]
  })

  const csvContent = buildCsv(headers, rows)
  const now = new Date().toISOString().slice(0, 10)
  downloadFile(
    csvContent,
    `servicos-sem-classificacao-fiscal-${now}.csv`,
    'text/csv;charset=utf-8;',
  )
}

interface ColumnMap {
  colCodigo: number
  colDescricao: number
  colPrefeitura: number
  colLc: number
  colComplemento: number
  colCnae: number
  colNaoFaturavel: number
  colGrupo: number
}

/**
 * Tenta identificar se uma lista de cabeçalhos possui as colunas esperadas do importador
 */
export function identifyColumns(headers: string[]): ColumnMap | null {
  let colCodigo = -1
  let colDescricao = -1
  let colPrefeitura = -1
  let colLc = -1
  let colComplemento = -1
  let colCnae = -1
  let colNaoFaturavel = -1
  let colGrupo = -1

  headers.forEach((h, idx) => {
    const norm = normalizeHeader(h)
    if (norm === 'codigo' || norm === 'cod' || norm === 'codigoitem' || norm === 'codigoorigem') {
      colCodigo = idx
    } else if (
      norm === 'descricao' ||
      norm === 'desc' ||
      norm === 'nome' ||
      norm === 'servico' ||
      norm === 'discriminacao'
    ) {
      colDescricao = idx
    } else if (
      norm.includes('prefeitura') ||
      norm.includes('codigomunicipal') ||
      norm.includes('municipal') ||
      norm === 'codprefeit' ||
      norm === 'codprefeitura'
    ) {
      colPrefeitura = idx
    } else if (
      norm === 'codigolc' ||
      norm === 'lc' ||
      norm === 'lc116' ||
      norm === 'codigolc116' ||
      norm === 'itemlc' ||
      norm === 'codigodeitemlc116' ||
      norm === 'codigoemissao'
    ) {
      colLc = idx
    } else if (
      norm.includes('complemento') ||
      norm.includes('subitem') ||
      norm.includes('itemcomplementar')
    ) {
      colComplemento = idx
    } else if (norm.includes('cnae')) {
      colCnae = idx
    } else if (
      norm.includes('naofaturavel') ||
      norm.includes('usointerno') ||
      norm.includes('faturavel') ||
      norm.includes('interno')
    ) {
      colNaoFaturavel = idx
    } else if (norm.includes('grupo')) {
      colGrupo = idx
    }
  })

  // Deve ter pelo menos Código e algum indicativo de serviço ou fiscal (descrição, lc, prefeitura, etc.)
  if (colCodigo !== -1 && (colDescricao !== -1 || colLc !== -1 || colPrefeitura !== -1)) {
    return {
      colCodigo,
      colDescricao,
      colPrefeitura,
      colLc,
      colComplemento,
      colCnae,
      colNaoFaturavel,
      colGrupo,
    }
  }

  return null
}

export const EXPECTED_HEADERS_DESCRIPTION =
  'Código | Descrição | Grupo | Código da Prefeitura | Código LC | Complemento | CNAE | Não Faturável'

/**
 * Lê o arquivo (XLSX, CSV ou XML) e extrai todas as abas.
 * Para CSV ou XML único, retorna como uma aba chamada "Dados".
 */
export async function extractSheetsFromFile(
  file:
    | File
    | { name: string; text: () => Promise<string>; arrayBuffer: () => Promise<ArrayBuffer> },
): Promise<SheetData[]> {
  const fileName = file.name.toLowerCase()

  if (fileName.endsWith('.xlsx')) {
    const buffer = await file.arrayBuffer()
    return await parseXlsxWorkbook(buffer)
  }

  const text = await file.text()

  // Se for XML Spreadsheet 2003
  if (text.includes('<Workbook') || text.includes('<Table') || fileName.endsWith('.xml')) {
    const rows = parseXmlSpreadsheet(text)
    return [{ sheetName: 'Planilha XML', rows }]
  }

  // Caso padrão: CSV delimitado por ponto-e-vírgula ou vírgula
  const rows = parseCsv(text)
  return [{ sheetName: 'CSV', rows }]
}

/**
 * Importa e aplica as classificações fiscais a partir de um File (XLSX, CSV ou XML)
 */
export async function importFiscalClassification(
  file:
    | File
    | { name: string; text: () => Promise<string>; arrayBuffer: () => Promise<ArrayBuffer> },
): Promise<ImportClassificationResult> {
  const sheets = await extractSheetsFromFile(file)

  if (!sheets || sheets.length === 0) {
    throw new Error('Nenhuma aba ou dado pôde ser lido do arquivo enviado.')
  }

  // 1. Percorrer TODAS as abas e localizar a primeira que tiver cabeçalho compatível
  let targetSheet: SheetData | null = null
  let colMap: ColumnMap | null = null
  let headerRowIndex = 0

  for (const sheet of sheets) {
    if (!sheet.rows || sheet.rows.length === 0) continue

    // Verifica as primeiras 5 linhas de cada aba procurando o cabeçalho
    for (let r = 0; r < Math.min(sheet.rows.length, 5); r++) {
      const candidateHeaders = sheet.rows[r]
      const map = identifyColumns(candidateHeaders)
      if (map) {
        targetSheet = sheet
        colMap = map
        headerRowIndex = r
        break
      }
    }

    if (targetSheet && colMap) break
  }

  if (!targetSheet || !colMap) {
    throw new Error(
      `Nenhuma aba com as colunas esperadas foi encontrada no arquivo. ` +
        `O sistema procura pelos cabeçalhos:\n${EXPECTED_HEADERS_DESCRIPTION}.\n` +
        `Abas sem essa estrutura são ignoradas. Verifique se o arquivo possui a planilha com a coluna "Código" e os campos fiscais.`,
    )
  }

  const dataRows = targetSheet.rows.slice(headerRowIndex + 1)
  if (dataRows.length === 0) {
    throw new Error(
      `A aba "${targetSheet.sheetName}" contém os cabeçalhos, mas nenhuma linha de dados.`,
    )
  }

  // 2. Carregar todos os serviços existentes no banco para correspondência
  const allServices = await pb.collection('products').getFullList<ProductModel>({
    filter: "tipo = 'Serviço'",
    expand: 'grupo',
  })

  // Indexa por código exato e maiúsculo
  const serviceByCode = new Map<string, ProductModel>()
  allServices.forEach((s) => {
    if (s.codigo) {
      serviceByCode.set(s.codigo.trim().toUpperCase(), s)
    }
  })

  const result: ImportClassificationResult = {
    totalProcessed: 0,
    updatedCount: 0,
    markedNonBillableCount: 0,
    notFoundCodes: [],
    ignoredCount: 0,
    errors: [],
    processedSheetName: targetSheet.sheetName,
    details: [],
    unclassifiedItems: [],
  }

  const {
    colCodigo,
    colDescricao,
    colPrefeitura,
    colLc,
    colComplemento,
    colCnae,
    colNaoFaturavel,
  } = colMap

  for (const row of dataRows) {
    const rawCode = (row[colCodigo] || '').trim()
    if (!rawCode) continue

    result.totalProcessed++
    const codeKey = rawCode.toUpperCase()
    const service = serviceByCode.get(codeKey)

    if (!service) {
      result.notFoundCodes.push(rawCode)
      result.details.push({
        codigo: rawCode,
        nome: colDescricao >= 0 ? (row[colDescricao] || '').trim() : '',
        action: 'not_found',
      })
      continue
    }

    // Extrai valores das colunas e normaliza "0" como não informado/vazio
    const valPrefeitura = colPrefeitura >= 0 ? normalizeCodeValue(row[colPrefeitura]) : ''
    const valLc = colLc >= 0 ? normalizeCodeValue(row[colLc]) : ''
    const valComplemento = colComplemento >= 0 ? normalizeCodeValue(row[colComplemento]) : ''
    const valCnae = colCnae >= 0 ? normalizeCodeValue(row[colCnae]) : ''
    const rawNaoFaturavel = colNaoFaturavel >= 0 ? (row[colNaoFaturavel] || '').trim() : ''

    // Regra: Não Faturável / Uso Interno
    // Se a coluna "Não Faturável" for "SIM" ou se Código LC/Prefeitura contiverem texto de "uso interno"
    const markAsNonBillable =
      isNonBillableValue(rawNaoFaturavel) ||
      isNonBillableValue(valLc) ||
      isNonBillableValue(valPrefeitura)

    const updatePayload: Record<string, any> = {}
    const changeLog: Record<string, string | boolean> = {}

    if (markAsNonBillable) {
      updatePayload.nao_faturavel = true
      changeLog.nao_faturavel = true
    } else {
      // Regra: Células vazias NÃO apagam valores existentes
      if (valPrefeitura !== '') {
        const cleaned = valPrefeitura.replace(/[^a-zA-Z0-9.\-_/]/g, '')
        updatePayload.codigo_municipal = cleaned
        changeLog.codigo_municipal = cleaned
      }

      if (valLc !== '') {
        updatePayload.codigo_emissao = valLc
        changeLog.codigo_emissao = valLc
        if (!valComplemento && valLc.includes('.')) {
          updatePayload.lc116 = valLc
          changeLog.lc116 = valLc
        }
      }

      if (valComplemento !== '') {
        updatePayload.lc116 = valComplemento
        changeLog.lc116 = valComplemento
      }

      if (valCnae !== '') {
        updatePayload.cnae = valCnae
        changeLog.cnae = valCnae
      }
    }

    // Se houver campos para atualizar
    if (Object.keys(updatePayload).length > 0) {
      try {
        await pb.collection('products').update(service.id, updatePayload)

        if (markAsNonBillable) {
          result.markedNonBillableCount++
          result.details.push({
            codigo: service.codigo,
            nome: service.nome,
            action: 'marked_non_billable',
            changes: changeLog,
          })
        } else {
          result.updatedCount++
          result.details.push({
            codigo: service.codigo,
            nome: service.nome,
            action: 'updated',
            changes: changeLog,
          })
        }
      } catch (err: any) {
        const msg = `Erro ao atualizar ${service.codigo} (${service.nome}): ${err?.message || 'Falha'}`
        result.errors.push(msg)
      }
    } else {
      result.ignoredCount++
      result.details.push({
        codigo: service.codigo,
        nome: service.nome,
        action: 'skipped',
      })
    }

    // Identificar itens que permaneceram sem classificação nesta linha:
    // Causa: linha não marcada como não faturável E valLc veio vazio E valPrefeitura veio vazio
    if (!markAsNonBillable && valLc === '' && valPrefeitura === '') {
      result.unclassifiedItems.push({
        id: service.id,
        codigo: service.codigo,
        nome: service.nome,
        grupoNome: service.expand?.grupo?.nome,
      })
    }
  }

  return result
}

export interface CheckItemReferenceResult {
  isReferenced: boolean
  reasons: string[]
}

/**
 * Verifica se um produto/serviço está referenciado em orçamentos/propostas, OS ou faturas
 */
export async function checkProductReferences(productId: string): Promise<CheckItemReferenceResult> {
  const reasons: string[] = []

  try {
    // 1. Orçamentos / Propostas (quote_items)
    const quoteItems = await pb.collection('quote_items').getList(1, 1, {
      filter: `produto = "${productId}"`,
    })
    if (quoteItems.totalItems > 0) {
      reasons.push(`${quoteItems.totalItems} proposta(s)/orçamento(s)`)
    }
  } catch (e) {
    console.warn('[checkProductReferences] Erro ao consultar quote_items:', e)
  }

  try {
    // 2. Ordens de Serviço (service_order_items)
    const soItems = await pb.collection('service_order_items').getList(1, 1, {
      filter: `produto = "${productId}"`,
    })
    if (soItems.totalItems > 0) {
      reasons.push(`${soItems.totalItems} ordem(ns) de serviço`)
    }
  } catch (e) {
    console.warn('[checkProductReferences] Erro ao consultar service_order_items:', e)
  }

  try {
    // 3. Faturas (invoice_items)
    const invoiceItems = await pb.collection('invoice_items').getList(1, 1, {
      filter: `produto = "${productId}"`,
    })
    if (invoiceItems.totalItems > 0) {
      reasons.push(`${invoiceItems.totalItems} fatura(s)`)
    }
  } catch (e) {
    console.warn('[checkProductReferences] Erro ao consultar invoice_items:', e)
  }

  return {
    isReferenced: reasons.length > 0,
    reasons,
  }
}

export interface ProcessUnclassifiedActionSummary {
  deletedCount: number
  markedNonBillableCount: number
  preservedBecauseReferencedCount: number
  errors: string[]
  details: {
    codigo: string
    nome: string
    outcome: 'deleted' | 'marked_non_billable' | 'referenced_converted'
    message: string
  }[]
}

/**
 * Executa a ação escolhida para itens não classificados:
 * - 'delete': tenta excluir; se o item estiver referenciado em propostas/OS, em vez de excluir,
 *   marca como nao_faturavel e avisa no relatório.
 * - 'mark_non_billable': marca todos diretamente como nao_faturavel (Uso interno).
 */
export async function processUnclassifiedItems(
  items: UnclassifiedServiceItem[],
  action: 'delete' | 'mark_non_billable',
): Promise<ProcessUnclassifiedActionSummary> {
  const summary: ProcessUnclassifiedActionSummary = {
    deletedCount: 0,
    markedNonBillableCount: 0,
    preservedBecauseReferencedCount: 0,
    errors: [],
    details: [],
  }

  for (const item of items) {
    if (action === 'mark_non_billable') {
      try {
        await pb.collection('products').update(item.id, {
          nao_faturavel: true,
        })
        summary.markedNonBillableCount++
        summary.details.push({
          codigo: item.codigo,
          nome: item.nome,
          outcome: 'marked_non_billable',
          message: 'Marcado como uso interno (não faturável).',
        })
      } catch (err: any) {
        summary.errors.push(`Erro ao marcar ${item.codigo}: ${err?.message || 'Falha'}`)
      }
    } else {
      // action === 'delete'
      try {
        // Verificar se está referenciado
        const refCheck = await checkProductReferences(item.id)

        if (refCheck.isReferenced) {
          // Não pode excluir definitivamente para não quebrar integridade referencial:
          // Marca como não faturável e avisa o usuário
          await pb.collection('products').update(item.id, {
            nao_faturavel: true,
          })
          summary.preservedBecauseReferencedCount++
          summary.details.push({
            codigo: item.codigo,
            nome: item.nome,
            outcome: 'referenced_converted',
            message: `Referenciado em ${refCheck.reasons.join(', ')}. Convertido para uso interno em vez de excluir.`,
          })
        } else {
          // Não está referenciado: pode excluir definitivamente
          await pb.collection('products').delete(item.id)
          summary.deletedCount++
          summary.details.push({
            codigo: item.codigo,
            nome: item.nome,
            outcome: 'deleted',
            message: 'Excluído com sucesso do catálogo.',
          })
        }
      } catch (err: any) {
        summary.errors.push(
          `Erro ao processar exclusão de ${item.codigo}: ${err?.message || 'Falha'}`,
        )
      }
    }
  }

  return summary
}
