// Serviço da Fase 1 do DP: base da folha gravada pelo gestor no Espelho de Ponto.
// Consulta/gravação na coleção folha_aprovacoes (migration 1786695118021).
// Extensão por novos módulos — nada das funções validadas do timeClockService é alterado.
import pb from '@/lib/pocketbase/client'
import type { FolhaAprovacaoModel, DecisaoHoraExtra } from '@/types/erp'

export interface FolhaAprovacaoLancamentoInput {
  colaborador: string
  nome_colaborador: string
  ano: number
  mes: number
  data_referencia: string
  tipo_lancamento: 'hora_extra' | 'falta' | 'aprovacao_mensal'
  minutos: number
  decisao: DecisaoHoraExtra
  status: 'validado' | 'pendente'
  justificativa?: string
  observacao?: string
  aprovado_por: string
  data_aprovacao: string
}

export interface FolhaAprovacaoSnapshot {
  totalExtraMinutes: number
  totalMissingMinutes: number
  totalWorkedMinutes: number
  totalExpectedMinutes: number
  totalMinutosNoturnosClt: number
  saldoBancoMinutos: number
}

/**
 * Lista os lançamentos de aprovação de folha de um colaborador num mês/ano.
 */
export async function listFolhaAprovacoes(params: {
  colaboradorId: string
  ano: number
  mes: number
}): Promise<FolhaAprovacaoModel[]> {
  if (!params.colaboradorId) return []
  try {
    const res = await pb.collection('folha_aprovacoes').getFullList<FolhaAprovacaoModel>({
      filter: `colaborador = "${params.colaboradorId}" && ano = ${params.ano} && mes = ${params.mes}`,
      sort: '-created',
    })
    return res
  } catch (err) {
    console.error('Erro ao listar aprovações de folha:', err)
    return []
  }
}

/**
 * Grava (create) um lançamento de aprovação de folha.
 */
export async function createFolhaAprovacao(
  input: FolhaAprovacaoLancamentoInput,
  snapshotJson?: string,
): Promise<FolhaAprovacaoModel> {
  return pb.collection('folha_aprovacoes').create<FolhaAprovacaoModel>({
    ...input,
    snapshot_json: snapshotJson || '',
  })
}

/**
 * Atualiza a decisão de um lançamento existente (pagar ↔ banco).
 */
export async function updateFolhaAprovacaoDecisao(params: {
  id: string
  decisao: DecisaoHoraExtra
  aprovadoPor: string
  dataAprovacao: string
  observacao?: string
}): Promise<FolhaAprovacaoModel> {
  return pb.collection('folha_aprovacoes').update<FolhaAprovacaoModel>(params.id, {
    decisao: params.decisao,
    aprovado_por: params.aprovadoPor,
    data_aprovacao: params.dataAprovacao,
    observacao: params.observacao || '',
  })
}

/**
 * Remove lançamentos (pagar × banco) de horas extras já registrados para o
 * colaborador/mês — usado ao regravar a decisão com a apuração atualizada.
 */
export async function deleteFolhaAprovacoesHoraExtra(params: {
  colaboradorId: string
  ano: number
  mes: number
}): Promise<void> {
  const existing = await listFolhaAprovacoes({
    colaboradorId: params.colaboradorId,
    ano: params.ano,
    mes: params.mes,
  })
  const extras = existing.filter((r) => r.tipo_lancamento === 'hora_extra')
  await Promise.all(extras.map((r) => pb.collection('folha_aprovacoes').delete(r.id)))
}

/**
 * Regrava a apuração do mês (horas extras: pagar × banco por lançamento; faltas
 * como lançamento pendente de decisão). Idempotente: remove os lançamentos de
 * hora_extra anteriores antes de gravar os novos.
 */
export async function syncFolhaAprovacoesFromMirror(params: {
  colaboradorId: string
  nomeColaborador: string
  ano: number
  mes: number
  gestorId: string
  totalExtraMinutes: number
  totalMissingMinutes: number
  totalWorkedMinutes: number
  totalExpectedMinutes: number
  totalMinutosNoturnosClt: number
  saldoBancoMinutos: number
  decisao: DecisaoHoraExtra | null
  observacao?: string
}): Promise<{ created: number }> {
  const dataRef = `${params.ano}-${String(params.mes).padStart(2, '0')}-01`
  const now = new Date().toISOString()
  const snapshot: FolhaAprovacaoSnapshot = {
    totalExtraMinutes: params.totalExtraMinutes,
    totalMissingMinutes: params.totalMissingMinutes,
    totalWorkedMinutes: params.totalWorkedMinutes,
    totalExpectedMinutes: params.totalExpectedMinutes,
    totalMinutosNoturnosClt: params.totalMinutosNoturnosClt,
    saldoBancoMinutos: params.saldoBancoMinutos,
  }
  const snapshotJson = JSON.stringify(snapshot)

  // Remove lançamentos anteriores de hora_extra do período (idempotência)
  await deleteFolhaAprovacoesHoraExtra({
    colaboradorId: params.colaboradorId,
    ano: params.ano,
    mes: params.mes,
  })

  let created = 0
  if (params.decisao && params.totalExtraMinutes > 0) {
    await createFolhaAprovacao(
      {
        colaborador: params.colaboradorId,
        nome_colaborador: params.nomeColaborador,
        ano: params.ano,
        mes: params.mes,
        data_referencia: dataRef,
        tipo_lancamento: 'hora_extra',
        minutos: params.totalExtraMinutes,
        decisao: params.decisao,
        status: 'validado',
        justificativa: '',
        observacao:
          params.observacao ||
          `Apuração do espelho ${params.mes}/${params.ano}: ${params.totalExtraMinutes} min de horas extras.`,
        aprovado_por: params.gestorId,
        data_aprovacao: now,
      },
      snapshotJson,
    )
    created++
  }

  // Faltas ficam como lançamento pendente (sem decisão pagar×banco) — Fase 3 trava
  if (params.totalMissingMinutes > 0) {
    await createFolhaAprovacao(
      {
        colaborador: params.colaboradorId,
        nome_colaborador: params.nomeColaborador,
        ano: params.ano,
        mes: params.mes,
        data_referencia: dataRef,
        tipo_lancamento: 'falta',
        minutos: params.totalMissingMinutes,
        decisao: 'sem_decisao',
        status: 'pendente',
        justificativa: '',
        observacao: `Apuração do espelho ${params.mes}/${params.ano}: ${params.totalMissingMinutes} min de faltas/atrasos.`,
        aprovado_por: params.gestorId,
        data_aprovacao: now,
      },
      snapshotJson,
    )
    created++
  }

  return { created }
}
