import pb from '@/lib/pocketbase/client'
import {
  PartnerCompanyModel,
  PartnerEmployeeModel,
  PartnerDocumentModel,
  PartnerDocumentType,
} from '@/types/erp'
import { sanitizeRelation, sanitizeDate } from '@/lib/pocketbase/payload'
import { sortByNome } from '@/lib/sortUtils'

// ============================================================================
// EMPRESAS PARCEIRAS (TERCEIRIZADAS)
// ============================================================================

export async function listPartnerCompanies(options?: {
  status?: 'Ativo' | 'Inativo' | 'Todos'
  search?: string
}): Promise<PartnerCompanyModel[]> {
  try {
    const filters: string[] = []
    if (options?.status && options.status !== 'Todos') {
      filters.push(`status = "${options.status}"`)
    }
    if (options?.search?.trim()) {
      const term = options.search.trim().replace(/"/g, '\\"')
      filters.push(
        `(razao_social ~ "${term}" || nome_fantasia ~ "${term}" || cnpj ~ "${term}" || responsavel_nome ~ "${term}")`,
      )
    }

    const records = await pb.collection('partner_companies').getFullList<PartnerCompanyModel>({
      filter: filters.length > 0 ? filters.join(' && ') : undefined,
      sort: 'razao_social',
      expand: 'responsavel_user',
      requestKey: null,
    })

    return sortByNome(records, (c) => c.nome_fantasia || c.razao_social)
  } catch (err) {
    console.error('Erro ao listar empresas parceiras:', err)
    return []
  }
}

export async function getPartnerCompanyById(id: string): Promise<PartnerCompanyModel | null> {
  try {
    return await pb.collection('partner_companies').getOne<PartnerCompanyModel>(id, {
      expand: 'responsavel_user',
      requestKey: null,
    })
  } catch (err) {
    console.error(`Erro ao buscar empresa parceira ${id}:`, err)
    return null
  }
}

export async function getPartnerCompanyByResponsibleUser(
  userId: string,
): Promise<PartnerCompanyModel | null> {
  try {
    const records = await pb.collection('partner_companies').getFullList<PartnerCompanyModel>({
      filter: `responsavel_user = "${userId}"`,
      sort: '-created',
      requestKey: null,
    })
    return records.length > 0 ? records[0] : null
  } catch (err) {
    console.error(`Erro ao buscar empresa do responsável ${userId}:`, err)
    return null
  }
}

export interface SavePartnerCompanyInput {
  id?: string
  razao_social: string
  nome_fantasia?: string
  cnpj: string
  responsavel_nome: string
  responsavel_telefone?: string
  responsavel_email?: string
  responsavel_user?: string
  telefone?: string
  email?: string
  cep?: string
  logradouro?: string
  numero?: string
  complemento?: string
  bairro?: string
  cidade?: string
  uf?: string
  status?: 'Ativo' | 'Inativo'
  observacoes?: string
}

export async function savePartnerCompany(
  input: SavePartnerCompanyInput,
): Promise<PartnerCompanyModel> {
  const payload: Record<string, any> = {
    razao_social: input.razao_social.trim(),
    nome_fantasia: input.nome_fantasia?.trim() || '',
    cnpj: input.cnpj.trim(),
    responsavel_nome: input.responsavel_nome.trim(),
    responsavel_telefone: input.responsavel_telefone?.trim() || '',
    responsavel_email: input.responsavel_email?.trim() || '',
    responsavel_user: sanitizeRelation(input.responsavel_user),
    telefone: input.telefone?.trim() || '',
    email: input.email?.trim() || '',
    cep: input.cep?.trim() || '',
    logradouro: input.logradouro?.trim() || '',
    numero: input.numero?.trim() || '',
    complemento: input.complemento?.trim() || '',
    bairro: input.bairro?.trim() || '',
    cidade: input.cidade?.trim() || '',
    uf: (input.uf?.trim() || '').toUpperCase(),
    status: input.status || 'Ativo',
    observacoes: input.observacoes?.trim() || '',
  }

  if (input.id) {
    return await pb.collection('partner_companies').update<PartnerCompanyModel>(input.id, payload)
  }
  return await pb.collection('partner_companies').create<PartnerCompanyModel>(payload)
}

// ============================================================================
// COLABORADORES DA PARCEIRA (ENXUTO: NOME + FUNÇÃO APENAS)
// ============================================================================

export async function listPartnerEmployees(
  empresaId: string,
  options?: { status?: 'Ativo' | 'Inativo' | 'Todos' },
): Promise<PartnerEmployeeModel[]> {
  try {
    const filters = [`empresa = "${empresaId}"`]
    if (options?.status && options.status !== 'Todos') {
      filters.push(`status = "${options.status}"`)
    }

    const records = await pb.collection('partner_employees').getFullList<PartnerEmployeeModel>({
      filter: filters.join(' && '),
      sort: 'nome_completo',
      requestKey: null,
    })

    return sortByNome(records, (e) => e.nome_completo)
  } catch (err) {
    console.error(`Erro ao listar colaboradores da empresa ${empresaId}:`, err)
    return []
  }
}

export interface SavePartnerEmployeeInput {
  id?: string
  empresa: string
  nome_completo: string
  funcao: string
  telefone?: string
  status?: 'Ativo' | 'Inativo'
  observacoes?: string
}

export async function savePartnerEmployee(
  input: SavePartnerEmployeeInput,
): Promise<PartnerEmployeeModel> {
  const payload: Record<string, any> = {
    empresa: sanitizeRelation(input.empresa),
    nome_completo: input.nome_completo.trim(),
    funcao: input.funcao.trim(),
    telefone: input.telefone?.trim() || '',
    status: input.status || 'Ativo',
    observacoes: input.observacoes?.trim() || '',
  }

  if (input.id) {
    return await pb.collection('partner_employees').update<PartnerEmployeeModel>(input.id, payload)
  }
  return await pb.collection('partner_employees').create<PartnerEmployeeModel>(payload)
}

/**
 * Inativa o colaborador (NUNCA exclui para preservar histórico)
 */
export async function inactivatePartnerEmployee(employeeId: string): Promise<PartnerEmployeeModel> {
  return await pb.collection('partner_employees').update<PartnerEmployeeModel>(employeeId, {
    status: 'Inativo',
  })
}

/**
 * Reativa o colaborador inativo
 */
export async function reactivatePartnerEmployee(employeeId: string): Promise<PartnerEmployeeModel> {
  return await pb.collection('partner_employees').update<PartnerEmployeeModel>(employeeId, {
    status: 'Ativo',
  })
}

// ============================================================================
// DOCUMENTOS E NRs (COLABORADORES OU RESPONSÁVEL)
// ============================================================================

export async function listPartnerDocuments(params: {
  empresaId: string
  colaboradorId?: string
  isResponsavel?: boolean
}): Promise<PartnerDocumentModel[]> {
  try {
    const filters = [`empresa = "${params.empresaId}"`]
    if (params.isResponsavel) {
      filters.push('is_responsavel = true')
    } else if (params.colaboradorId) {
      filters.push(`colaborador = "${params.colaboradorId}"`)
    }

    const records = await pb.collection('partner_documents').getFullList<PartnerDocumentModel>({
      filter: filters.join(' && '),
      sort: '-created',
      expand: 'colaborador,empresa',
      requestKey: null,
    })

    return records
  } catch (err) {
    console.error('Erro ao listar documentos da parceira:', err)
    return []
  }
}

export interface SavePartnerDocumentInput {
  id?: string
  empresa: string
  colaborador?: string
  is_responsavel?: boolean
  tipo_documento: PartnerDocumentType
  titulo: string
  numero_certificado?: string
  data_emissao?: string
  data_validade?: string
  observacoes?: string
  arquivoFile?: File
}

export async function savePartnerDocument(
  input: SavePartnerDocumentInput,
): Promise<PartnerDocumentModel> {
  const formData = new FormData()
  formData.append('empresa', sanitizeRelation(input.empresa) || '')
  if (input.colaborador) {
    formData.append('colaborador', sanitizeRelation(input.colaborador) || '')
  }
  formData.append('is_responsavel', input.is_responsavel ? 'true' : 'false')
  formData.append('tipo_documento', input.tipo_documento)
  formData.append('titulo', input.titulo.trim())
  if (input.numero_certificado?.trim()) {
    formData.append('numero_certificado', input.numero_certificado.trim())
  }
  const cleanEmissao = sanitizeDate(input.data_emissao)
  if (cleanEmissao) formData.append('data_emissao', cleanEmissao)
  const cleanValidade = sanitizeDate(input.data_validade)
  if (cleanValidade) formData.append('data_validade', cleanValidade)
  if (input.observacoes?.trim()) {
    formData.append('observacoes', input.observacoes.trim())
  }
  if (input.arquivoFile) {
    formData.append('arquivo', input.arquivoFile)
  }

  if (input.id) {
    return await pb.collection('partner_documents').update<PartnerDocumentModel>(input.id, formData)
  }
  return await pb.collection('partner_documents').create<PartnerDocumentModel>(formData)
}

export async function deletePartnerDocument(id: string): Promise<boolean> {
  try {
    await pb.collection('partner_documents').delete(id)
    return true
  } catch (err) {
    console.error(`Erro ao excluir documento ${id}:`, err)
    return false
  }
}

export function getPartnerDocumentFileUrl(doc: PartnerDocumentModel): string | null {
  if (!doc.arquivo) return null
  return pb.files.getURL(doc, doc.arquivo)
}

/**
 * Avalia o status de validade de um documento (alerta visual)
 */
export function evaluatePartnerDocValidity(dataValidade?: string): {
  isVencido: boolean
  isVencendo30: boolean
  diasRestantes: number | null
  statusLabel: 'Válido' | 'Vence em breve' | 'Vencido' | 'Sem validade'
} {
  if (!dataValidade) {
    return {
      isVencido: false,
      isVencendo30: false,
      diasRestantes: null,
      statusLabel: 'Sem validade',
    }
  }

  const valDate = new Date(dataValidade.split('T')[0] + 'T00:00:00').getTime()
  const today = new Date().setHours(0, 0, 0, 0)
  const diffDays = Math.ceil((valDate - today) / (1000 * 60 * 60 * 24))

  if (diffDays < 0) {
    return {
      isVencido: true,
      isVencendo30: false,
      diasRestantes: diffDays,
      statusLabel: 'Vencido',
    }
  }
  if (diffDays <= 30) {
    return {
      isVencido: false,
      isVencendo30: true,
      diasRestantes: diffDays,
      statusLabel: 'Vence em breve',
    }
  }
  return {
    isVencido: false,
    isVencendo30: false,
    diasRestantes: diffDays,
    statusLabel: 'Válido',
  }
}
