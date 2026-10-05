import pb from '@/lib/pocketbase/client'
import { RecordModel } from 'pocketbase'

export interface CustomerModel extends RecordModel {
  nome_razao: string
  nome_fantasia?: string
  tipo: 'PF' | 'PJ'
  documento: string
  inscricao_estadual?: string
  inscricao_municipal?: string
  email?: string
  telefone?: string
  telefone_secundario?: string
  website?: string
  observacoes?: string
  cep?: string
  logradouro?: string
  numero?: string
  complemento?: string
  bairro?: string
  cidade?: string
  uf?: string
  pais?: string
  nota_email?: string
  sem_ie?: boolean
  status?: 'Ativo' | 'Inativo'
}

export interface ProductGroupModel extends RecordModel {
  nome: string
  cor?: string
}

export interface ProductModel extends RecordModel {
  codigo: string
  nome: string
  tipo: 'Produto' | 'Serviço'
  grupo?: string
  descricao?: string
  unidade_medida?: string
  preco_venda: number
  custo_unitario?: number
  estoque_minimo?: number
  status?: 'Ativo' | 'Inativo'
  ncm?: string
  cfop?: string
  codigo_emissao?: string
  aliquota_icms?: number
  aliquota_ipi?: number
  expand?: {
    grupo?: ProductGroupModel
  }
}

export interface StockMovementModel extends RecordModel {
  produto: string
  tipo: 'entrada' | 'saida'
  quantidade: number
  motivo: 'venda' | 'compra' | 'ajuste' | 'perda' | 'os' | 'producao'
  data: string
  observacoes?: string
  usuario?: string
  expand?: {
    produto?: ProductModel
    usuario?: { name?: string; email?: string }
  }
}

export interface QuoteItemModel extends RecordModel {
  orcamento: string
  ambiente?: string
  grupo_nome?: string
  produto?: string
  nome_item?: string
  quantidade?: number
  preco_unitario: number
  desconto_percentual?: number
  subtotal?: number
  tipo_item?: 'produto' | 'servico'
  expand?: {
    produto?: ProductModel
  }
}

export interface QuoteModel extends RecordModel {
  numero: string
  cliente: string
  ambiente?: string
  data_emissao?: string
  validade?: string
  status?: 'Rascunho' | 'Enviado' | 'Aprovado' | 'Recusado' | 'Convertido' | 'Expirado'
  observacoes?: string
  expand?: {
    cliente?: CustomerModel
    'quote_items(orcamento)'?: QuoteItemModel[]
  }
}

export interface ProposalModel extends RecordModel {
  numero: string
  cliente?: string
  descricao?: string
  valor?: number
  data?: string
  validade?: string
  status?: 'Rascunho' | 'Enviada' | 'Aceita' | 'Rejeitada' | 'Contrato Gerado'
  orcamento_origem?: string
  expand?: {
    cliente?: CustomerModel
    orcamento_origem?: QuoteModel
  }
}

export interface ContractModel extends RecordModel {
  numero: string
  nome?: string
  cliente: string
  valor_mensal: number
  data_inicio?: string
  data_fim?: string
  recorrente?: boolean
  automatico?: boolean
  intervalo?: 'Mensal' | 'Quinzenal' | 'Semanal'
  dia_referencia?: number
  status?: 'Ativo' | 'Pausado' | 'Encerrado' | 'Cancelado'
  proposta_id?: string
  descricao?: string
  expand?: {
    cliente?: CustomerModel
  }
}

export interface ServiceOrderNoteModel extends RecordModel {
  os: string
  texto: string
  criado_por?: string
  expand?: {
    criado_por?: { name?: string; email?: string }
  }
}

export interface ServiceOrderItemModel extends RecordModel {
  os: string
  produto?: string
  tipo_item?: 'produto' | 'servico'
  nome_item?: string
  quantidade?: number
  preco_unitario?: number
  subtotal?: number
  expand?: {
    produto?: ProductModel
  }
}

export interface ServiceOrderModel extends RecordModel {
  numero: string
  cliente?: string
  descricao?: string
  responsavel?: string
  prioridade?: 'Baixa' | 'Media' | 'Alta' | 'Urgente'
  status?: 'Aberta' | 'Em Andamento' | 'Aguardando Pecas' | 'Concluida' | 'Cancelada'
  data_abertura?: string
  data_conclusao?: string
  total?: number
  expand?: {
    cliente?: CustomerModel
    responsavel?: { name?: string; email?: string }
  }
}

export interface InvoiceItemModel extends RecordModel {
  fatura: string
  produto?: string
  nome_item?: string
  quantidade?: number
  preco_unitario?: number
  subtotal?: number
  custo_unitario?: number
  ncm?: string
  cfop?: string
  codigo_emissao?: string
  aliquota_icms?: number
  aliquota_ipi?: number
}

export interface InvoiceModel extends RecordModel {
  numero: string
  cliente: string
  tipo: 'servico' | 'produto'
  data_emissao?: string
  data_vencimento?: string
  status?: 'Rascunho' | 'Emitida' | 'Paga' | 'Vencida' | 'Cancelada'
  valor?: number
  custo_total?: number
  margem?: number
  provedor?: 'nuvem_fiscal' | 'focus_nfe' | 'enotas' | 'manual'
  numero_provedor?: string
  url_provedor?: string
  contrato_id?: string
  link_os?: string
  link_orcamento?: string
  observacoes?: string
  expand?: {
    cliente?: CustomerModel
  }
}

export interface ExpenseModel extends RecordModel {
  descricao: string
  categoria:
    | 'Compras'
    | 'Salários'
    | 'Marketing'
    | 'Aluguel'
    | 'Utilidades'
    | 'Impostos'
    | 'Transporte'
    | 'Software'
    | 'Outros'
  valor: number
  data?: string
  status?: 'Paga' | 'Pendente'
  forma_pagamento?: 'Pix' | 'Cartao' | 'Boleto' | 'Transferencia' | 'Dinheiro'
  observacoes?: string
}

export interface FiscalSettingsModel extends RecordModel {
  singleton_key: string
  empresa_razao_social?: string
  empresa_cnpj?: string
  empresa_ie?: string
  empresa_im?: string
  regime_tributario?: 'Simples Nacional' | 'Lucro Presumido' | 'Lucro Real' | 'MEI'
  aliquota_padrao_icms?: number
  aliquota_padrao_ipi?: number
  provedor?: 'nuvem_fiscal' | 'focus_nfe' | 'enotas' | 'nenhum'
  ambiente?: 'producao' | 'homologacao'
  token_nuvem_fiscal?: string
  client_id_focus?: string
  client_secret_focus?: string
  token_enotas?: string
  conectado?: boolean
  motivo_conexao?: string
}

export type UserRole = 'Admin' | 'Financeiro' | 'Operador' | 'Consultor'

export interface CompanySettingsModel extends RecordModel {
  singleton_key: string
  nome?: string
  logo?: string
  cnpj?: string
  ie?: string
  endereco?: string
  email_contato?: string
  telefone?: string
}

// Helpers de geração sequencial de códigos
export async function getNextSequence(collection: string, prefix: string): Promise<string> {
  try {
    const list = await pb.collection(collection).getList(1, 1, {
      sort: '-created',
    })
    const count = list.totalItems + 1
    return `${prefix}-${String(count).padStart(4, '0')}`
  } catch {
    return `${prefix}-0001`
  }
}
