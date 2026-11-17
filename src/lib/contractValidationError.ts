// v0.0.661 — Tradução de erros de validação do PocketBase (400) para mensagens por campo em pt-BR.
// Substitui o "Failed to create record." genérico na tela de contratos: o usuário precisa saber
// QUAL campo corrigir (obrigatório, valor fora da lista, número duplicado, formato inválido).
// Estrutural: vale para create e update da coleção contracts.

// Rótulos amigáveis dos campos da coleção contracts (subset usado pelo formulário)
const LABELS_CAMPOS: Record<string, string> = {
  numero: 'Número do contrato',
  nome: 'Nome do contrato',
  cliente: 'Cliente',
  endereco_execucao: 'Endereço de execução',
  valor_mensal: 'Valor mensal',
  valor_locacao_mensal: 'Mensalidade de locação',
  data_inicio: 'Data de início',
  data_fim: 'Data de término',
  status: 'Status',
  intervalo: 'Intervalo de cobrança',
  dia_referencia: 'Dia de referência para emissão',
  dia_emissao: 'Dia de emissão',
  dia_vencimento: 'Dia de vencimento',
  tipo_contrato: 'Tipo de contrato',
  tipo_contrato_outro: 'Descrição do tipo (Outro)',
  modalidade: 'Modalidade',
  tipo_pagamento: 'Forma de pagamento',
  indice_reajuste: 'Índice de reajuste',
  periodo_reajuste: 'Período de reajuste',
  centro_custo: 'Centro de custo',
  vendedor: 'Consultor / Vendedor',
  documento_fiscal_tipo: 'Tipo de documento fiscal',
  lc116_codigo: 'Código LC 116',
  composicao_tipo: 'Origem da composição',
  itens_json: 'Itens do contrato',
  componentes_json: 'Componentes do contrato',
  meses_locacao: 'Prazo de locação (meses)',
  markup: 'Markup',
  taxa_implantacao: 'Taxa de implantação',
  custo_materiais: 'Custo de materiais',
  valor_visita_improdutiva: 'Valor da visita improdutiva',
  prazo_chamado_ordinario: 'Prazo de chamado ordinário',
  prazo_chamado_urgente: 'Prazo de chamado urgente',
  proposta_id: 'Proposta vinculada',
}

const labelCampo = (campo: string): string => LABELS_CAMPOS[campo] || campo

interface PocketBaseValidationError {
  response?: {
    message?: string
    data?: Record<string, { code?: string; message?: string }>
  }
  message?: string
  status?: number
}

// Traduz a mensagem genérica de um código de validação do PocketBase
const traduzirRegra = (campo: string, codigo: string | undefined, msgOriginal: string): string => {
  const label = labelCampo(campo)
  switch (codigo) {
    case 'validation_required':
      return `${label} é obrigatório.`
    case 'validation_values_mismatch':
      return `${label} contém um valor fora da lista permitida (${msgOriginal || 'valor inválido'}).`
    case 'validation_is_unique':
      return `${label} já está em uso por outro contrato — informe um número diferente.`
    case 'validation_min_items_constraint':
      return `${label}: selecione ao menos uma opção.`
    case 'validation_length_out_of_range':
      return `${label} está fora do tamanho permitido.`
    case 'validation_number_out_of_range':
      return `${label} está fora da faixa numérica permitida.`
    case 'validation_invalid_date':
    case 'validation_date_out_of_range':
      return `${label} tem uma data inválida.`
    case 'validation_invalid_datetime':
      return `${label} tem uma data/hora inválida.`
    case 'validation_no_match':
      return `${label} inválido — verifique o valor informado.`
    default:
      return msgOriginal ? `${label}: ${msgOriginal}` : `${label} não passou na validação.`
  }
}

/**
 * Recebe um erro qualquer lançado pelo SDK do PocketBase em create/update de contrato
 * e devolve uma mensagem em pt-BR, por campo, pronta para exibir na tela.
 * Erros que não são validação do PocketBase caem em mensagens genéricas seguras.
 */
export function traduzirErroPocketbase(err: unknown): string {
  const e = err as PocketBaseValidationError
  const data = e?.response?.data

  // 400 de validação do PocketBase: response.data = { campo: { code, message } }
  if (e?.response?.data && typeof data === 'object') {
    const partes = Object.entries(data).map(([campo, detalhe]) =>
      traduzirRegra(campo, detalhe?.code, detalhe?.message || ''),
    )
    if (partes.length > 0) {
      return partes.join(' ')
    }
  }

  // Erros de autenticação/regra de acesso
  if (e?.status === 403 || /only the superusers|authorization/i.test(e?.message || '')) {
    return 'Você não tem permissão para salvar este contrato.'
  }

  // Número duplicado pode vir como mensagem genérica do índice UNIQUE
  if (/UNIQUE constraint failed.*contracts\.numero/i.test(e?.message || '')) {
    return 'Já existe um contrato com este número — informe um número diferente.'
  }

  return e?.message || 'Erro inesperado ao salvar o contrato.'
}
