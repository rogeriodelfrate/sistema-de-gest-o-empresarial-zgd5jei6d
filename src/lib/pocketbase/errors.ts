import { ClientResponseError } from 'pocketbase'

export type FieldErrors = Record<string, string>

/**
 * Mapeamento de nomes de campos técnicos para rótulos legíveis em português
 */
const FIELD_LABELS: Record<string, string> = {
  nome_razao: 'Razão Social / Nome Completo',
  nome_fantasia: 'Nome Fantasia',
  tipo: 'Tipo de Pessoa (PF/PJ)',
  documento: 'CNPJ / CPF',
  inscricao_estadual: 'Inscrição Estadual',
  inscricao_municipal: 'Inscrição Municipal',
  email: 'E-mail Comercial',
  telefone: 'Telefone Principal',
  telefone_secundario: 'Telefone Secundário',
  website: 'Website',
  observacoes: 'Observações',
  cep: 'CEP',
  logradouro: 'Logradouro / Rua',
  numero: 'Número',
  complemento: 'Complemento',
  bairro: 'Bairro',
  cidade: 'Cidade',
  uf: 'Estado (UF)',
  pais: 'País',
  nota_email: 'E-mail Fiscal para NF',
  sem_ie: 'Isenção de IE',
  status: 'Status',
  contato_nome: 'Nome do Contato',
  codigo_municipio_ibge: 'Código do Município (IBGE)',
  latitude: 'Latitude',
  longitude: 'Longitude',
  cliente: 'Cliente',
  nome_unidade: 'Nome da Unidade / Obra',
  e_principal: 'Unidade Principal',
  codigo: 'Código',
  nome: 'Nome',
  preco_venda: 'Preço de Venda',
  custo_unitario: 'Custo Unitário',
  unidade_medida: 'Unidade de Medida',
}

/**
 * Traduz mensagens comuns do PocketBase para português
 */
function translatePocketBaseMessage(msg: string): string {
  if (!msg) return 'Valor inválido'
  const trimmed = msg.trim()

  if (/cannot be blank|is required|must be set/i.test(trimmed)) {
    return 'é obrigatório e não pode ficar em branco.'
  }
  if (/must be unique|already exists|unique constraint/i.test(trimmed)) {
    return 'já está cadastrado no sistema (valor duplicado).'
  }
  if (/must be a valid email/i.test(trimmed)) {
    return 'não é um e-mail válido.'
  }
  if (/must be a valid url/i.test(trimmed)) {
    return 'não é uma URL válida.'
  }
  if (/must be a number/i.test(trimmed)) {
    return 'deve ser um número válido.'
  }
  if (/invalid format/i.test(trimmed)) {
    return 'formato inválido.'
  }
  if (/failed to create/i.test(trimmed)) {
    return 'falha ao criar registro.'
  }
  if (/failed to update/i.test(trimmed)) {
    return 'falha ao atualizar registro.'
  }

  return trimmed
}

export function extractFieldErrors(error: unknown): FieldErrors {
  if (!error) return {}

  // Se for ClientResponseError do PocketBase
  if (error instanceof ClientResponseError) {
    const data = error.response?.data
    if (!data || typeof data !== 'object') return {}
    const errors: FieldErrors = {}
    for (const [field, detail] of Object.entries(data)) {
      if (
        detail &&
        typeof detail === 'object' &&
        'message' in detail &&
        typeof (detail as { message: unknown }).message === 'string'
      ) {
        errors[field] = translatePocketBaseMessage((detail as { message: string }).message)
      } else if (typeof detail === 'string') {
        errors[field] = translatePocketBaseMessage(detail)
      }
    }
    return errors
  }

  // Se tiver response.data genérico (ex: axios ou fetch wrapper)
  const anyErr = error as any
  if (anyErr?.response?.data && typeof anyErr.response.data === 'object') {
    const data = anyErr.response.data
    const errors: FieldErrors = {}
    for (const [field, detail] of Object.entries(data)) {
      if (detail && typeof detail === 'object' && 'message' in (detail as any)) {
        errors[field] = translatePocketBaseMessage((detail as any).message)
      } else if (typeof detail === 'string') {
        errors[field] = translatePocketBaseMessage(detail)
      }
    }
    return errors
  }

  // Se tiver propriedade data direta
  if (anyErr?.data && typeof anyErr.data === 'object') {
    const errors: FieldErrors = {}
    for (const [field, detail] of Object.entries(anyErr.data)) {
      if (detail && typeof detail === 'object' && 'message' in (detail as any)) {
        errors[field] = translatePocketBaseMessage((detail as any).message)
      } else if (typeof detail === 'string') {
        errors[field] = translatePocketBaseMessage(detail)
      }
    }
    return errors
  }

  return {}
}

export function getErrorMessage(
  error: unknown,
  fallback = 'Ocorreu um erro ao processar a solicitação.',
): string {
  if (!error) return fallback

  const fieldErrors = extractFieldErrors(error)
  const fieldKeys = Object.keys(fieldErrors)

  if (fieldKeys.length > 0) {
    const list = fieldKeys.map((k) => {
      const label = FIELD_LABELS[k] || k
      const msg = fieldErrors[k]
      return `${label}: ${msg}`
    })
    return list.join(' • ')
  }

  if (error instanceof ClientResponseError) {
    if (error.status === 400) {
      return (
        error.message ||
        'Dados inválidos enviados ao servidor. Verifique os campos obrigatórios e preenchidos.'
      )
    }
    if (error.status === 403) {
      return 'Você não possui permissão para realizar esta operação.'
    }
    if (error.status === 404) {
      return 'Registro não encontrado no servidor.'
    }
    if (error.status === 503 || error.status === 502) {
      return 'Serviço temporariamente indisponível. Tente novamente em instantes.'
    }
    return error.message || fallback
  }

  if (error instanceof Error) {
    return error.message || fallback
  }

  if (typeof error === 'string') {
    return error
  }

  return fallback
}
