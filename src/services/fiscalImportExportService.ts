import pb from '@/lib/pocketbase/client'
import { ProductModel } from '@/types/erp'
import { buildCsv, downloadFile, parseCsv, parseXmlSpreadsheet } from '@/lib/csvHelper'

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

export interface ImportClassificationResult {
  totalProcessed: number
  updatedCount: number
  markedNonBillableCount: number
  notFoundCodes: string[]
  ignoredCount: number
  errors: string[]
  details: {
    codigo: string
    nome: string
    action: 'updated' | 'marked_non_billable' | 'not_found' | 'skipped'
    changes?: Record<string, string | boolean>
  }[]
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
 * Normaliza códigos fiscais: remove espaços e aceita formatação com ou sem pontuação
 */
export function normalizeCodeValue(val: string | null | undefined): string {
  if (!val) return ''
  return String(val).trim()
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

  return (
    s === 'sim' ||
    s === 's' ||
    s === 'yes' ||
    s === 'y' ||
    s === '1' ||
    s === 'true' ||
    s.includes('nao faturavel') ||
    s.includes('não faturável') ||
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

/**
 * Importa e aplica as classificações fiscais a partir do texto do arquivo (CSV ou XML)
 */
export async function importFiscalClassification(
  fileContent: string,
  fileName: string,
): Promise<ImportClassificationResult> {
  let parsedRows: string[][] = []

  // Se for XML Spreadsheet
  if (
    fileContent.includes('<Workbook') ||
    fileContent.includes('<Table') ||
    fileName.endsWith('.xml')
  ) {
    parsedRows = parseXmlSpreadsheet(fileContent)
  }

  // Se não obteve linhas ou for CSV regular
  if (parsedRows.length === 0) {
    parsedRows = parseCsv(fileContent)
  }

  if (parsedRows.length < 2) {
    throw new Error('O arquivo não contém linhas de dados suficientes ou está vazio.')
  }

  const rawHeaders = parsedRows[0]
  const dataRows = parsedRows.slice(1)

  // Mapeia colunas por normalização
  let colCodigo = -1
  let colDescricao = -1
  let colPrefeitura = -1
  let colLc = -1
  let colComplemento = -1
  let colCnae = -1
  let colNaoFaturavel = -1

  rawHeaders.forEach((h, idx) => {
    const norm = normalizeHeader(h)
    if (norm === 'codigo' || norm === 'cod' || norm === 'codigoitem') {
      colCodigo = idx
    } else if (norm === 'descricao' || norm === 'nome' || norm === 'servico') {
      colDescricao = idx
    } else if (
      norm.includes('prefeitura') ||
      norm.includes('codigomunicipal') ||
      norm.includes('municipal')
    ) {
      colPrefeitura = idx
    } else if (
      norm === 'codigolc' ||
      norm === 'lc' ||
      norm === 'lc116' ||
      norm === 'codigolc116' ||
      norm === 'itemlc' ||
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
      norm.includes('interno')
    ) {
      colNaoFaturavel = idx
    }
  })

  if (colCodigo === -1) {
    throw new Error(
      'Não foi encontrada a coluna "Código" na planilha. Verifique o cabeçalho do arquivo.',
    )
  }

  // Carregar todos os serviços existentes no banco para correspondência
  const allServices = await pb.collection('products').getFullList<ProductModel>({
    filter: "tipo = 'Serviço'",
  })

  // Indexa por código exato e código em maiúsculo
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
    details: [],
  }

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

    // Extrai valores das colunas
    const valPrefeitura = colPrefeitura >= 0 ? (row[colPrefeitura] || '').trim() : ''
    const valLc = colLc >= 0 ? (row[colLc] || '').trim() : ''
    const valComplemento = colComplemento >= 0 ? (row[colComplemento] || '').trim() : ''
    const valCnae = colCnae >= 0 ? (row[colCnae] || '').trim() : ''
    const valNaoFaturavel = colNaoFaturavel >= 0 ? (row[colNaoFaturavel] || '').trim() : ''

    // Regra 3: Se o usuário preencher algo como "NÃO FATURÁVEL" ou "uso interno" na coluna Código LC
    // OU se marcou a coluna extra "Não Faturável" como SIM
    const markAsNonBillable =
      isNonBillableValue(valNaoFaturavel) ||
      isNonBillableValue(valLc) ||
      isNonBillableValue(valPrefeitura)

    const updatePayload: Record<string, any> = {}
    const changeLog: Record<string, string | boolean> = {}

    if (markAsNonBillable) {
      updatePayload.nao_faturavel = true
      changeLog.nao_faturavel = true
    } else {
      // Regra 2: Células vazias NÃO apagam valores existentes
      if (valPrefeitura !== '') {
        const cleaned = valPrefeitura.replace(/[^a-zA-Z0-9.\-_/]/g, '')
        updatePayload.codigo_municipal = cleaned
        changeLog.codigo_municipal = cleaned
      }

      if (valLc !== '') {
        updatePayload.codigo_emissao = valLc
        changeLog.codigo_emissao = valLc
        // Se lc116 não estiver preenchido e não vier complemento, pode adotar o valLc se for no formato xx.xx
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
  }

  return result
}
