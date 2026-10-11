import pb from '@/lib/pocketbase/client'
import { sanitizeRelation, sanitizeDate, sanitizeText } from '@/lib/pocketbase/payload'
import {
  CnhFineModel,
  CnhFineSeverity,
  CnhFineStatus,
  CnhFineDecision,
  CnhMonthlyReminderModel,
  EmployeeModel,
  VehicleModel,
} from '@/types/erp'

export interface CnhPointsSummary {
  pontosUltimos12Meses: number
  totalMultas12Meses: number
  gravissimasCount: number
  gravesCount: number
  mediasCount: number
  levesCount: number
  limitePontos: 20 | 30 | 40
  percentualLimite: number
  atingiuLimite: boolean
  atingiuAlerta70: boolean
  statusNivel: 'normal' | 'atencao' | 'critico'
  mensagemStatus: string
}

export const CNH_PONTOS_POR_GRAVIDADE: Record<CnhFineSeverity, number> = {
  Leve: 3,
  Média: 4,
  Grave: 5,
  Gravíssima: 7,
}

export const CNH_VALOR_BASE_CTB: Record<CnhFineSeverity, number> = {
  Leve: 88.38,
  Média: 130.16,
  Grave: 195.23,
  Gravíssima: 293.47,
}

/**
 * Calcula o saldo de pontos na janela móvel de 12 meses conforme as regras do CTB Art. 261:
 * - 40 pontos caso não conste nenhuma infração gravíssima
 * - 30 pontos com 1 infração gravíssima
 * - 20 pontos com 2 ou mais infrações gravíssimas
 * Alerta em 70% do limite configurado.
 */
export function calculateCnhPointsSummary(
  fines: CnhFineModel[],
  referenceDate: Date = new Date(),
): CnhPointsSummary {
  const cutoffDate = new Date(referenceDate)
  cutoffDate.setFullYear(cutoffDate.getFullYear() - 1)
  const cutoffStr = cutoffDate.toISOString().slice(0, 10)

  // Filtrar apenas multas nos últimos 12 meses que não foram canceladas
  const activeFines = fines.filter((f) => {
    if (f.status === 'cancelada') return false
    const dateStr = f.data_infracao ? f.data_infracao.slice(0, 10) : ''
    return dateStr >= cutoffStr
  })

  let pontos = 0
  let gravissimas = 0
  let graves = 0
  let medias = 0
  let leves = 0

  for (const f of activeFines) {
    const pts = typeof f.pontos === 'number' ? f.pontos : CNH_PONTOS_POR_GRAVIDADE[f.gravidade] || 0
    pontos += pts

    if (f.gravidade === 'Gravíssima') gravissimas++
    else if (f.gravidade === 'Grave') graves++
    else if (f.gravidade === 'Média') medias++
    else if (f.gravidade === 'Leve') leves++
  }

  // Limite legal de pontuação (Art. 261 CTB)
  let limite: 20 | 30 | 40 = 40
  if (gravissimas >= 2) {
    limite = 20
  } else if (gravissimas === 1) {
    limite = 30
  }

  const percentual = limite > 0 ? (pontos / limite) * 100 : 0
  const atingiuLimite = pontos >= limite
  const atingiuAlerta70 = percentual >= 70 && !atingiuLimite

  let statusNivel: 'normal' | 'atencao' | 'critico' = 'normal'
  let mensagemStatus = 'Situação Regular da CNH'

  if (atingiuLimite) {
    statusNivel = 'critico'
    mensagemStatus = `LIMITE ATINGIDO OU EXCEDIDO! ${pontos}/${limite} pontos (Processo de suspensão do direito de dirigir)`
  } else if (atingiuAlerta70) {
    statusNivel = 'atencao'
    mensagemStatus = `ALERTA DE ATENÇÃO: ${pontos}/${limite} pontos (${Math.round(percentual)}% do limite). Risco iminente de suspensão.`
  } else if (pontos > 0) {
    mensagemStatus = `${pontos}/${limite} pontos acumulados nos últimos 12 meses.`
  }

  return {
    pontosUltimos12Meses: pontos,
    totalMultas12Meses: activeFines.length,
    gravissimasCount: gravissimas,
    gravesCount: graves,
    mediasCount: medias,
    levesCount: leves,
    limitePontos: limite,
    percentualLimite: Math.min(100, Math.round(percentual)),
    atingiuLimite,
    atingiuAlerta70,
    statusNivel,
    mensagemStatus,
  }
}

/**
 * Busca a lista completa de multas com expansão de funcionário e veículo.
 */
export async function listCnhFines(filter?: string): Promise<CnhFineModel[]> {
  return pb.collection('cnh_fines').getFullList<CnhFineModel>({
    filter: filter || '',
    sort: '-data_infracao',
    expand: 'funcionario,veiculo',
  })
}

/**
 * Busca multas de um colaborador específico.
 */
export async function getFinesByEmployee(employeeId: string): Promise<CnhFineModel[]> {
  return pb.collection('cnh_fines').getFullList<CnhFineModel>({
    filter: `funcionario = "${employeeId}"`,
    sort: '-data_infracao',
    expand: 'funcionario,veiculo',
  })
}

export interface SaveCnhFineInput {
  id?: string
  funcionario: string
  veiculo?: string
  veiculo_placa?: string
  veiculo_modelo?: string
  veiculo_empresa?: boolean
  numero_auto: string
  data_infracao: string
  hora_infracao?: string
  data_notificacao?: string
  orgao_autuador: string
  descricao_infracao: string
  codigo_infracao?: string
  gravidade: CnhFineSeverity
  pontos?: number
  valor_original?: number
  valor_final?: number
  prazo_indicacao_condutor?: string
  prazo_defesa?: string
  status?: CnhFineStatus
  decisao_tipo?: CnhFineDecision
  condutor_indicado_nome?: string
  condutor_indicado_cpf?: string
  condutor_indicado_cnh?: string
  condutor_indicado_cnh_categoria?: string
  condutor_indicado_cnh_validade?: string
  multa_dobrada?: boolean
  ciencia_registrada?: boolean
  ciencia_data?: string
  ciencia_horario?: string
  ciencia_usuario_nome?: string
  ciencia_texto_concordancia?: string
  data_pagamento?: string
  valor_pago?: number
  despesa_financeiro_id?: string
  observacoes?: string
  anexo_notificacao?: File | null
  comprovante_pagamento?: File | null
}

/**
 * Cria ou atualiza uma multa. Se for veículo PJ e sem indicação, dobra o valor final se configurado.
 */
export async function saveCnhFine(input: SaveCnhFineInput): Promise<CnhFineModel> {
  const pontos =
    typeof input.pontos === 'number' ? input.pontos : CNH_PONTOS_POR_GRAVIDADE[input.gravidade] || 3

  const valorOriginal =
    typeof input.valor_original === 'number' && input.valor_original > 0
      ? input.valor_original
      : CNH_VALOR_BASE_CTB[input.gravidade] || 130.16

  const valorFinal = input.multa_dobrada ? valorOriginal * 2 : valorOriginal

  const formData = new FormData()
  const cleanFuncId = sanitizeRelation(input.funcionario) || input.funcionario
  formData.append('funcionario', cleanFuncId)
  const cleanVeicId = sanitizeRelation(input.veiculo)
  if (cleanVeicId) formData.append('veiculo', cleanVeicId)
  if (input.veiculo_placa) formData.append('veiculo_placa', input.veiculo_placa)
  if (input.veiculo_modelo) formData.append('veiculo_modelo', input.veiculo_modelo)
  formData.append('veiculo_empresa', String(!!input.veiculo_empresa))

  formData.append('numero_auto', input.numero_auto.trim())
  const cleanDataInfracao = sanitizeDate(input.data_infracao) || input.data_infracao
  formData.append('data_infracao', cleanDataInfracao)
  if (input.hora_infracao) formData.append('hora_infracao', input.hora_infracao)
  const cleanDataNotif = sanitizeDate(input.data_notificacao)
  if (cleanDataNotif) formData.append('data_notificacao', cleanDataNotif)
  formData.append('orgao_autuador', input.orgao_autuador.trim())
  formData.append('descricao_infracao', input.descricao_infracao.trim())
  if (input.codigo_infracao) formData.append('codigo_infracao', input.codigo_infracao.trim())
  formData.append('gravidade', input.gravidade)
  formData.append('pontos', String(pontos))
  formData.append('valor_original', String(valorOriginal))
  formData.append('valor_final', String(valorFinal))

  const cleanPrazoInd = sanitizeDate(input.prazo_indicacao_condutor)
  if (cleanPrazoInd) {
    formData.append('prazo_indicacao_condutor', cleanPrazoInd)
  }
  const cleanPrazoDef = sanitizeDate(input.prazo_defesa)
  if (cleanPrazoDef) {
    formData.append('prazo_defesa', cleanPrazoDef)
  }

  formData.append('status', input.status || 'notificada')
  formData.append('decisao_tipo', input.decisao_tipo || 'nenhuma')

  if (input.condutor_indicado_nome) {
    formData.append('condutor_indicado_nome', input.condutor_indicado_nome.trim())
  }
  if (input.condutor_indicado_cpf) {
    formData.append('condutor_indicado_cpf', input.condutor_indicado_cpf.trim())
  }
  if (input.condutor_indicado_cnh) {
    formData.append('condutor_indicado_cnh', input.condutor_indicado_cnh.trim())
  }
  if (input.condutor_indicado_cnh_categoria) {
    formData.append('condutor_indicado_cnh_categoria', input.condutor_indicado_cnh_categoria.trim())
  }
  if (input.condutor_indicado_cnh_validade) {
    formData.append('condutor_indicado_cnh_validade', input.condutor_indicado_cnh_validade)
  }

  formData.append('multa_dobrada', String(!!input.multa_dobrada))
  formData.append('ciencia_registrada', String(!!input.ciencia_registrada))

  if (input.ciencia_data) formData.append('ciencia_data', input.ciencia_data)
  if (input.ciencia_horario) formData.append('ciencia_horario', input.ciencia_horario)
  if (input.ciencia_usuario_nome) {
    formData.append('ciencia_usuario_nome', input.ciencia_usuario_nome)
  }
  if (input.ciencia_texto_concordancia) {
    formData.append('ciencia_texto_concordancia', input.ciencia_texto_concordancia)
  }

  if (input.data_pagamento) formData.append('data_pagamento', input.data_pagamento)
  if (typeof input.valor_pago === 'number') {
    formData.append('valor_pago', String(input.valor_pago))
  }
  if (input.despesa_financeiro_id) {
    formData.append('despesa_financeiro_id', input.despesa_financeiro_id)
  }
  if (input.observacoes) formData.append('observacoes', input.observacoes.trim())

  if (input.anexo_notificacao instanceof File) {
    formData.append('anexo_notificacao', input.anexo_notificacao)
  }
  if (input.comprovante_pagamento instanceof File) {
    formData.append('comprovante_pagamento', input.comprovante_pagamento)
  }

  if (input.id) {
    return pb.collection('cnh_fines').update<CnhFineModel>(input.id, formData, {
      expand: 'funcionario,veiculo',
    })
  }

  return pb.collection('cnh_fines').create<CnhFineModel>(formData, {
    expand: 'funcionario,veiculo',
  })
}

export interface RegisterEmployeeCienciaInput {
  fineId: string
  decisao: CnhFineDecision // 'indicar_condutor' | 'assumir_sem_indicacao'
  condutorIndicado?: {
    nome: string
    cpf: string
    cnh: string
    categoria?: string
    validade?: string
  }
  usuarioNome: string
  veiculoEmpresa: boolean
  valorOriginal: number
}

/**
 * Registra o fluxo central de escolha do funcionário:
 * (a) INDICAR O CONDUTOR: migra a multa/condutor registrado e dá ciência com desconto da taxa/multa
 * (b) ASSUMIR / NÃO INDICAR (veículo da empresa): multa em dobro (valor total = 2x) com registro explícito
 * Em ambos os casos, registra a CIÊNCIA formal com concordância do desconto em folha.
 */
export async function registerEmployeeCiencia(
  input: RegisterEmployeeCienciaInput,
): Promise<CnhFineModel> {
  const now = new Date()
  const dataStr = now.toISOString().slice(0, 10)
  const horaStr = now.toTimeString().slice(0, 5)

  const isAssumirSemIndicacao = input.decisao === 'assumir_sem_indicacao'
  const isMultaDobrada = isAssumirSemIndicacao && input.veiculoEmpresa
  const valorFinal = isMultaDobrada ? input.valorOriginal * 2 : input.valorOriginal

  let textoConcordancia = ''
  if (isAssumirSemIndicacao) {
    textoConcordancia = `Eu, ${input.usuarioNome}, declaro estar ciente da autuação da infração de trânsito em veículo de propriedade da empresa. Opto por não indicar outro condutor e assumo a responsabilidade pela multa com penalidade em dobro (Art. 257 § 8º do CTB - NIC), no valor final de R$ ${valorFinal.toFixed(2)}, concordando expressamente com o desconto do respectivo valor em folha de pagamento ou acerto financeiro, nos termos do art. 462 § 1º da CLT.`
  } else {
    const cNome = input.condutorIndicado?.nome || 'Condutor Indicado'
    const cCpf = input.condutorIndicado?.cpf || '-'
    const cCnh = input.condutorIndicado?.cnh || '-'
    textoConcordancia = `Eu, ${input.usuarioNome}, declaro sob as penas da lei a indicação do real condutor do veículo no momento da infração: ${cNome} (CPF: ${cCpf}, CNH: ${cCnh}). Estou ciente dos prazos e procedimentos legais perante o órgão autuador e concordo com o acompanhamento e eventuais descontos administrativos cabíveis.`
  }

  const status: CnhFineStatus = isAssumirSemIndicacao ? 'sem_indicacao_dobrada' : 'indicado'

  const updateData: Record<string, any> = {
    decisao_tipo: input.decisao,
    multa_dobrada: isMultaDobrada,
    valor_final: valorFinal,
    status,
    ciencia_registrada: true,
    ciencia_data: dataStr,
    ciencia_horario: horaStr,
    ciencia_usuario_nome: input.usuarioNome,
    ciencia_texto_concordancia: textoConcordancia,
  }

  if (input.decisao === 'indicar_condutor' && input.condutorIndicado) {
    updateData.condutor_indicado_nome = input.condutorIndicado.nome.trim()
    updateData.condutor_indicado_cpf = input.condutorIndicado.cpf.trim()
    updateData.condutor_indicado_cnh = input.condutorIndicado.cnh.trim()
    if (input.condutorIndicado.categoria) {
      updateData.condutor_indicado_cnh_categoria = input.condutorIndicado.categoria.trim()
    }
    if (input.condutorIndicado.validade) {
      updateData.condutor_indicado_cnh_validade = input.condutorIndicado.validade
    }
  }

  return pb.collection('cnh_fines').update<CnhFineModel>(input.fineId, updateData, {
    expand: 'funcionario,veiculo',
  })
}

/**
 * Registra o pagamento/baixa da multa com opção de integração opcional de despesa no Financeiro.
 */
export async function registerFinePayment(params: {
  fineId: string
  dataPagamento: string
  valorPago: number
  comprovante?: File | null
  observacoes?: string
  lancarComoDespesaFinanceiro?: boolean
  fineRecord?: CnhFineModel
}): Promise<CnhFineModel> {
  const formData = new FormData()
  formData.append('data_pagamento', params.dataPagamento)
  formData.append('valor_pago', String(params.valorPago))
  formData.append('status', 'paga')
  if (params.observacoes) formData.append('observacoes', params.observacoes)
  if (params.comprovante instanceof File) {
    formData.append('comprovante_pagamento', params.comprovante)
  }

  let despesaId = ''
  if (params.lancarComoDespesaFinanceiro && params.fineRecord) {
    try {
      const fine = params.fineRecord
      const autoNum = fine.numero_auto || fine.id
      const descr = `Multa de Trânsito - Auto ${autoNum} (${fine.veiculo_placa || 'Veículo'})`

      const expense = await pb.collection('expenses').create({
        descricao: descr,
        categoria: 'Transporte',
        valor: params.valorPago,
        data: params.dataPagamento,
        status: 'Paga',
        forma_pagamento: 'Pix',
        observacoes: `Baixa de multa de trânsito vinculada ao colaborador ${fine.expand?.funcionario?.nome || 'Colaborador'}. Auto: ${autoNum}. Gravidade: ${fine.gravidade}.`,
      })
      despesaId = expense.id
      formData.append('despesa_financeiro_id', despesaId)
    } catch (err) {
      console.warn('Falha opcional ao criar despesa no Financeiro:', err)
    }
  }

  return pb.collection('cnh_fines').update<CnhFineModel>(params.fineId, formData, {
    expand: 'funcionario,veiculo',
  })
}

/**
 * Exclui um registro de multa (apenas Admin/Gestor).
 */
export async function deleteCnhFine(id: string): Promise<boolean> {
  return pb.collection('cnh_fines').delete(id)
}

/**
 * Lembretes Mensais: verifica se há lembrete para o mês atual ou executa a apuração sob demanda
 * (útil para boot no app ou botão de verificação do gestor se o cron ainda não tiver rodado).
 */
export async function getLatestCnhReminder(): Promise<CnhMonthlyReminderModel | null> {
  try {
    const list = await pb
      .collection('cnh_monthly_reminders')
      .getList<CnhMonthlyReminderModel>(1, 1, {
        sort: '-created',
      })
    return list.items[0] || null
  } catch (_) {
    return null
  }
}

/**
 * Gera ou atualiza o lembrete mensal no frontend (executável no boot/app quando o gestor entra).
 */
export async function triggerCnhMonthlyCheck(
  employees: EmployeeModel[],
  fines: CnhFineModel[],
): Promise<CnhMonthlyReminderModel> {
  const today = new Date()
  const mesRef = today.toISOString().slice(0, 7) // "YYYY-MM"
  const dataExec = today.toISOString().slice(0, 10)

  // Calcular alertas por funcionário
  const alertas: any[] = []
  let totalHabilitados = 0
  let totalPontosGeral = 0

  for (const emp of employees) {
    if (emp.status === 'Desligado') continue
    if (emp.cnh_numero) totalHabilitados++

    const empFines = fines.filter((f) => f.funcionario === emp.id)
    const summary = calculateCnhPointsSummary(empFines, today)
    totalPontosGeral += summary.pontosUltimos12Meses

    if (summary.pontosUltimos12Meses > 0 || emp.cnh_numero) {
      if (summary.statusNivel !== 'normal' || summary.pontosUltimos12Meses > 0) {
        alertas.push({
          funcionario_id: emp.id,
          funcionario_nome: emp.nome,
          cnh_numero: emp.cnh_numero || 'Não informada',
          cnh_categoria: emp.cnh_categoria || '-',
          pontos: summary.pontosUltimos12Meses,
          limite_pontos: summary.limitePontos,
          percentual_atingido: summary.percentualLimite,
          gravissimas: summary.gravissimasCount,
          status_alerta: summary.statusNivel,
        })
      }
    }
  }

  const payload = {
    mes_referencia: mesRef,
    dia_execucao: today.getDate(),
    data_execucao: dataExec,
    total_colaboradores_habilitados: totalHabilitados,
    total_pontos_acumulados_geral: totalPontosGeral,
    colaboradores_alerta_json: alertas,
    mensagem: `Lembrete Mensal de CNH (${mesRef}): É recomendável realizar a conferência manual da pontuação das CNHs dos colaboradores no portal do Detran/gov.br. Há ${alertas.length} colaborador(es) com pontuação ou atenção na empresa.`,
    visualizado: false,
  }

  try {
    const existing = await pb
      .collection('cnh_monthly_reminders')
      .getFirstListItem<CnhMonthlyReminderModel>(`mes_referencia = "${mesRef}"`)
    return await pb
      .collection('cnh_monthly_reminders')
      .update<CnhMonthlyReminderModel>(existing.id, payload)
  } catch (_) {
    return await pb.collection('cnh_monthly_reminders').create<CnhMonthlyReminderModel>(payload)
  }
}

/**
 * Marca o lembrete mensal como visualizado pelo gestor.
 */
export async function markCnhReminderAsViewed(
  reminderId: string,
  userName: string,
): Promise<CnhMonthlyReminderModel> {
  return pb.collection('cnh_monthly_reminders').update<CnhMonthlyReminderModel>(reminderId, {
    visualizado: true,
    visualizado_em: new Date().toISOString(),
    visualizado_por_nome: userName,
  })
}
