import pb from '@/lib/pocketbase/client'
import { CommissionStatusControlModel, CommissionStatusType, ExpenseModel } from '@/types/erp'

export interface UpsertCommissionStatusParams {
  chave_registro: string
  mes_ano: string
  vendedor_id: string
  vendedor_nome?: string
  proposta_id?: string
  proposta_numero?: string
  cliente_nome?: string
  tipo_comissao?: string
  valor_base?: number
  percentual?: number
  valor_comissao: number
  status: CommissionStatusType
  data_programada?: string
  data_pagamento?: string
  observacoes?: string
  atualizado_por_nome?: string
}

/**
 * Busca todos os registros de controle de comissões para um mês_ano específico ou todos
 */
export async function getCommissionStatusList(
  mes_ano?: string,
): Promise<CommissionStatusControlModel[]> {
  try {
    const filter = mes_ano && mes_ano !== 'all' ? `mes_ano = '${mes_ano}'` : ''
    return await pb
      .collection('commission_status_control')
      .getFullList<CommissionStatusControlModel>({
        filter,
        sort: '-created',
      })
  } catch (err) {
    console.warn('Erro ao listar commission_status_control:', err)
    return []
  }
}

/**
 * Atualiza ou insere o status de comissão de um item (chave_registro)
 * Se status mudar para PROGRAMADA ou PAGA -> lança/atualiza despesa em `expenses` (categoria Compras/Outros com prefixo Comissão ou Salários)
 * Se status mudar para REPROVADA ou APROVADA -> se houver despesa lançada antes vinculada, estorna/remove ou cancela a expense
 */
export async function updateCommissionStatus(
  params: UpsertCommissionStatusParams,
): Promise<CommissionStatusControlModel> {
  const {
    chave_registro,
    mes_ano,
    vendedor_id,
    vendedor_nome = '',
    proposta_id = '',
    proposta_numero = '',
    cliente_nome = '',
    tipo_comissao = 'venda',
    valor_base = 0,
    percentual = 0,
    valor_comissao,
    status,
    data_programada,
    data_pagamento,
    observacoes = '',
    atualizado_por_nome = '',
  } = params

  // 1. Verificar se já existe registro em commission_status_control
  let existingRecord: CommissionStatusControlModel | null = null
  try {
    existingRecord = await pb
      .collection('commission_status_control')
      .getFirstListItem<CommissionStatusControlModel>(`chave_registro = '${chave_registro}'`)
  } catch (_) {
    existingRecord = null
  }

  let savedRecord: CommissionStatusControlModel

  const payload: Partial<CommissionStatusControlModel> = {
    chave_registro,
    mes_ano,
    vendedor_id,
    vendedor_nome,
    proposta_id,
    proposta_numero,
    cliente_nome,
    tipo_comissao,
    valor_base,
    percentual,
    valor_comissao,
    status,
    data_programada: data_programada || undefined,
    data_pagamento: data_pagamento || undefined,
    observacoes,
    atualizado_por_nome,
  }

  if (existingRecord) {
    savedRecord = await pb
      .collection('commission_status_control')
      .update<CommissionStatusControlModel>(existingRecord.id, payload)
  } else {
    savedRecord = await pb
      .collection('commission_status_control')
      .create<CommissionStatusControlModel>(payload)
  }

  // 2. Integração com Financeiro (expenses)
  // Quando status passa para PROGRAMADA ou PAGA: lançar o valor como CUSTO no Financeiro
  // Ao reverter/reprovar: estornar (excluir ou zerar a despesa correspondente)
  await syncCommissionWithExpenses({
    chaveRegistro: chave_registro,
    status,
    valorComissao: valor_comissao,
    vendedorNome: vendedor_nome,
    propostaNumero: proposta_numero,
    clienteNome: cliente_nome,
    mesAno: mes_ano,
    dataProgramada: data_programada,
    dataPagamento: data_pagamento,
  })

  return savedRecord
}

interface SyncExpenseParams {
  chaveRegistro: string
  status: CommissionStatusType
  valorComissao: number
  vendedorNome: string
  propostaNumero: string
  clienteNome: string
  mesAno: string
  dataProgramada?: string
  dataPagamento?: string
}

async function syncCommissionWithExpenses({
  chaveRegistro,
  status,
  valorComissao,
  vendedorNome,
  propostaNumero,
  clienteNome,
  mesAno,
  dataProgramada,
  dataPagamento,
}: SyncExpenseParams) {
  try {
    const expenseIdentifierTag = `[COMISSAO:${chaveRegistro}]`

    // Buscar despesa existente vinculada a esta chave_registro
    let existingExpense: ExpenseModel | null = null
    try {
      existingExpense = await pb
        .collection('expenses')
        .getFirstListItem<ExpenseModel>(`observacoes ~ '${expenseIdentifierTag}'`)
    } catch (_) {
      existingExpense = null
    }

    if (status === 'PROGRAMADA' || status === 'PAGA') {
      const dataVenc =
        status === 'PAGA'
          ? dataPagamento || new Date().toISOString().slice(0, 10)
          : dataProgramada || new Date().toISOString().slice(0, 10)

      const expStatus: 'Paga' | 'Pendente' = status === 'PAGA' ? 'Paga' : 'Pendente'

      const desc = `Comissão Comercial — ${vendedorNome || 'Vendedor'}${
        propostaNumero ? ` (Proposta #${propostaNumero})` : ''
      }${clienteNome ? ` - ${clienteNome}` : ''}`

      const obs = `${expenseIdentifierTag} Lançamento automático de comissão referente a ${mesAno}. Status: ${status}.`

      if (existingExpense) {
        // Atualizar
        await pb.collection('expenses').update(existingExpense.id, {
          descricao: desc,
          valor: valorComissao,
          data: dataVenc,
          status: expStatus,
          observacoes: obs,
        })
      } else {
        // Criar
        await pb.collection('expenses').create({
          descricao: desc,
          categoria: 'Outros', // ou Salários
          valor: valorComissao,
          data: dataVenc,
          status: expStatus,
          forma_pagamento: 'Pix',
          observacoes: obs,
        })
      }
    } else {
      // Status APROVADA ou REPROVADA -> Se existia despesa programada/paga, estornar (remover do Contas a Pagar)
      if (existingExpense) {
        await pb.collection('expenses').delete(existingExpense.id)
      }
    }
  } catch (err) {
    console.warn('Aviso ao sincronizar comissão com o módulo Financeiro:', err)
  }
}
