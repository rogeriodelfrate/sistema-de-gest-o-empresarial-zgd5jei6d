import { useCallback, useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { resolveBackendBaseUrl } from '@/lib/backendUrlRuntime'

// ————————————————————————————————————————————————————————————————
// DTOs rígidos — Lançamento de Despesas em campo (módulo Operacional).
// Sem any. Fonte de verdade: coleção expense_entries (migration
// 1786695800001) e rota /backend/v1/despesas/campos/ler (hook
// route_comprovante_ler_despesa.js, agente nativo Leitor de Comprovantes).
// ————————————————————————————————————————————————————————————————

export const DESPESA_CATEGORIAS = [
  'Materiais',
  'Serviços',
  'Estacionamento',
  'Hospedagem',
  'Pedágio',
  'Refeição',
  'Reparos',
  'Táxi/Uber',
  'Frete',
  'Outros',
] as const

export type DespesaCategoria = (typeof DESPESA_CATEGORIAS)[number]

export const DESPESA_VINCULOS = [
  'os',
  'proposta',
  'operacional',
  'administrativo',
  'comercial',
  'outro',
] as const
export type DespesaVinculo = (typeof DESPESA_VINCULOS)[number]

export const DESPESA_STATUS = [
  'lancada',
  'pendente_vinculo',
  'conferida',
  'aprovada',
  'rejeitada',
] as const
export type DespesaStatus = (typeof DESPESA_STATUS)[number]

/** Mensagem EXATA definida pelo usuário para falha de vínculo a projeto. */
export const MENSAGEM_VINCULO_INDISPONIVEL =
  'não é possível lançar a despesa, por que porque o controle financeiro do projeto indicado ainda não disponível. Informe o ocorrido para o gestor'

export interface DespesaVinculoData {
  tipo: DespesaVinculo
  osId: string | null
  osLabel: string | null
  outroTexto: string | null
  propostaId: string | null
}

/** Resultado da criação via rota com guard de vínculo (hook
 * expense_vinculo_guard.js — a autoridade da regra é o backend). */
export interface DespesaCriacaoResultado {
  id: string
  status: DespesaStatus
  pendente_vinculo: boolean
  mensagem_vinculo: string
  projeto_id: string
}

interface VinculoVerificarResponse {
  disponivel: boolean
  mensagem: string
  projeto_id: string
}

/** Registro da coleção expense_entries (campos que o app lê). */
export interface ExpenseEntry {
  id: string
  usuario: string
  usuario_nome: string
  categoria: DespesaCategoria
  descricao: string
  valor: number
  data_despesa: string
  vinculo_tipo: DespesaVinculo
  vinculo_os: string | null
  vinculo_proposta: string | null
  vinculo_outro_texto: string
  comprovante_foto: string
  comprovante_leitura_json: string | null
  status: DespesaStatus
  created: string
  /** Aprovação pelo gestor (peça 2) — gravados server-side pelo hook. */
  aprovada_por: string | null
  aprovada_em: string | null
  reembolso: boolean | null
}

export interface LeituraComprovante {
  valor: number | null
  data_despesa: string | null
  estabelecimento: string | null
  forma_pagamento: string | null
  confianca: string | null
  observacoes: string | null
  campos_nao_lidos: string[] | null
}

/** Payload de gravação — exatamente os campos da coleção. Fluxo com foto:
 * despesa_id opcional (o guard atualiza a despesa provisória criada para a
 * leitura, preservando a foto — ver criarDespesaViaGuard). */
export interface DespesaCreatePayload {
  despesa_id?: string
  categoria: DespesaCategoria
  descricao: string
  valor: number
  data_despesa: string
  vinculo_tipo: DespesaVinculo
  vinculo_os: string | null
  vinculo_proposta: string | null
  vinculo_outro_texto: string
}

interface ComprovanteLerResponse {
  valor: number | null
  data_despesa: string | null
  estabelecimento: string | null
  forma_pagamento: string | null
  confianca: string | null
  observacoes: string | null
  campos_nao_lidos: string[] | null
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Parse defensivo do cache de leitura gravado na coleção. */
export function parseLeituraJson(raw: string | null | undefined): LeituraComprovante | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) return null
    const num = (v: unknown): number | null => (typeof v === 'number' && isFinite(v) ? v : null)
    const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
    const arr = (v: unknown): string[] | null =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null
    return {
      valor: num(parsed['valor']),
      data_despesa: str(parsed['data_despesa']),
      estabelecimento: str(parsed['estabelecimento']),
      forma_pagamento: str(parsed['forma_pagamento']),
      confianca: str(parsed['confianca']),
      observacoes: str(parsed['observacoes']),
      campos_nao_lidos: arr(parsed['campos_nao_lidos']),
    }
  } catch {
    return null
  }
}

function isCategoria(v: unknown): v is DespesaCategoria {
  return typeof v === 'string' && (DESPESA_CATEGORIAS as readonly string[]).includes(v)
}

function isVinculo(v: unknown): v is DespesaVinculo {
  return typeof v === 'string' && (DESPESA_VINCULOS as readonly string[]).includes(v)
}

function isStatus(v: unknown): v is DespesaStatus {
  return typeof v === 'string' && (DESPESA_STATUS as readonly string[]).includes(v)
}

/** Normaliza um registro bruto do PocketBase para o DTO ExpenseEntry. */
export function toExpenseEntry(raw: Record<string, unknown>): ExpenseEntry | null {
  const id = typeof raw['id'] === 'string' ? raw['id'] : null
  const categoria = raw['categoria']
  const valor = raw['valor']
  const vinculo = raw['vinculo_tipo']
  if (!id || !isCategoria(categoria) || typeof valor !== 'number' || !isVinculo(vinculo)) {
    return null
  }
  const str = (v: unknown): string => (typeof v === 'string' ? v : '')
  const optStr = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
  const status = raw['status']
  return {
    id,
    usuario: str(raw['usuario']),
    usuario_nome: str(raw['usuario_nome']),
    categoria,
    descricao: str(raw['descricao']),
    valor,
    data_despesa: str(raw['data_despesa']),
    vinculo_tipo: vinculo,
    vinculo_os: optStr(raw['vinculo_os']),
    vinculo_proposta: optStr(raw['vinculo_proposta']),
    vinculo_outro_texto: str(raw['vinculo_outro_texto']),
    comprovante_foto: str(raw['comprovante_foto']),
    comprovante_leitura_json: optStr(raw['comprovante_leitura_json']),
    status: isStatus(status) ? status : 'lancada',
    created: str(raw['created']),
    aprovada_por: optStr(raw['aprovada_por']),
    aprovada_em: optStr(raw['aprovada_em']),
    reembolso: typeof raw['reembolso'] === 'boolean' ? raw['reembolso'] : null,
  }
}

/** URL do arquivo de foto do comprovante (coleção expense_entries).
 * Sem opts: URL completa (para abrir/visualizar); com thumb: miniatura. */
export function comprovanteFotoUrl(entry: ExpenseEntry, opts?: { thumb?: string }): string {
  return pb.files.getUrl(entry as unknown as Record<string, unknown>, entry.comprovante_foto, {
    thumb: '200x200',
    ...opts,
  })
}

/** Lê um comprovante por foto usando o agente nativo Leitor de Comprovantes.
 * A foto DEVE estar anexada ao registro (expense comprovante_foto) — a rota
 * lê pela URL pública do arquivo. */
export async function lerComprovanteDespesa(entryId: string): Promise<LeituraComprovante> {
  const dados = await comprovanteLerRequest({ despesa_id: entryId, force: true })
  return normalizarLeitura(dados)
}

/** Lê o comprovante DIRETO pela foto (data URL da captura), sem precisar de
 * registro salvo antes — mesmo padrão da rota irmã /frota/km/ler-painel.
 * Assim a leitura automática acontece na hora da foto, antes de o usuário
 * preencher qualquer campo. */
export async function lerComprovantePorFoto(dataUrl: string): Promise<LeituraComprovante> {
  if (!dataUrl) throw new Error('Foto do comprovante não informada para a leitura')
  const dados = await comprovanteLerRequest({ image_url: dataUrl, force: true })
  return normalizarLeitura(dados)
}

function normalizarLeitura(dados: ComprovanteLerResponse): LeituraComprovante {
  return {
    valor: typeof dados.valor === 'number' && isFinite(dados.valor) ? dados.valor : null,
    data_despesa: typeof dados.data_despesa === 'string' ? dados.data_despesa : null,
    estabelecimento: typeof dados.estabelecimento === 'string' ? dados.estabelecimento : null,
    forma_pagamento: typeof dados.forma_pagamento === 'string' ? dados.forma_pagamento : null,
    confianca: typeof dados.confianca === 'string' ? dados.confianca : null,
    observacoes: typeof dados.observacoes === 'string' ? dados.observacoes : null,
    campos_nao_lidos: Array.isArray(dados.campos_nao_lidos)
      ? dados.campos_nao_lidos.filter((x): x is string => typeof x === 'string')
      : null,
  }
}

interface ComprovanteLerBody {
  despesa_id?: string
  image_url?: string
  force?: boolean
}

async function comprovanteLerRequest(body: ComprovanteLerBody): Promise<ComprovanteLerResponse> {
  const baseUrl = await resolveBackendBaseUrl()
  const token = pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : ''
  let res: Response
  try {
    res = await fetch(`${baseUrl}/backend/v1/despesas/comprovante/ler`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: token,
      },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('Falha de conexão ao ler o comprovante — preencha os dados manualmente')
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '')
    throw new Error(`Falha na leitura (${res.status}): ${txt.slice(0, 140)}`)
  }
  return (await res.json()) as ComprovanteLerResponse
}

/** Cria a despesa (sem foto). Foto e leitura são anexados depois,
 * porque o arquivo precisa do id do registro.
 * createRule exige @request.body.usuario = auth.id; status é obrigatório
 * no schema (inicia 'lancada'). */
export async function criarDespesa(payload: DespesaCreatePayload): Promise<ExpenseEntry> {
  const usuarioId = (typeof pb.authStore.model?.id === 'string' && pb.authStore.model.id) || ''
  if (!usuarioId) throw new Error('Sessão expirada — entre novamente para lançar a despesa')
  const raw = await pb.collection('expense_entries').create({
    usuario: usuarioId,
    categoria: payload.categoria,
    descricao: payload.descricao,
    valor: payload.valor,
    data_despesa: payload.data_despesa,
    vinculo_tipo: payload.vinculo_tipo,
    vinculo_os: payload.vinculo_os,
    vinculo_proposta: payload.vinculo_proposta,
    vinculo_outro_texto: payload.vinculo_outro_texto,
    status: 'lancada',
  })
  const entry = toExpenseEntry(raw as unknown as Record<string, unknown>)
  if (!entry) throw new Error('Resposta inválida do backend ao gravar a despesa')
  return entry
}

/** Atualiza a despesa provisória com os dados conferidos pelo usuário. */
export async function atualizarDespesa(id: string, payload: DespesaCreatePayload): Promise<void> {
  await pb.collection('expense_entries').update(id, {
    categoria: payload.categoria,
    descricao: payload.descricao,
    valor: payload.valor,
    data_despesa: payload.data_despesa,
    vinculo_tipo: payload.vinculo_tipo,
    vinculo_os: payload.vinculo_os,
    vinculo_proposta: payload.vinculo_proposta,
    vinculo_outro_texto: payload.vinculo_outro_texto,
  })
}

/** Anexa a foto do cupom/nota ao registro já criado. */
export async function anexarFotoDespesa(entryId: string, file: File): Promise<string> {
  const formData = new FormData()
  formData.append('comprovante_foto', file)
  const raw = await pb.collection('expense_entries').update(entryId, formData)
  const filename = typeof raw['comprovante_foto'] === 'string' ? raw['comprovante_foto'] : ''
  if (!filename) throw new Error('Falha ao anexar a foto do comprovante')
  return filename
}

export interface DespesaOsOption {
  id: string
  label: string
}

/** Lista leve de OS para o seletor de vínculo (campo, mobile). */
export function useDespesaOsOptions(): {
  options: DespesaOsOption[]
  loading: boolean
  reload: () => void
} {
  const [options, setOptions] = useState<DespesaOsOption[]>([])
  const [loading, setLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const list = await pb.collection('service_orders').getList(1, 60, {
        sort: '-created',
        filter: "status != 'Cancelada'",
      })
      const mapped: DespesaOsOption[] = list.items.map((o: Record<string, unknown>) => {
        const id = typeof o['id'] === 'string' ? o['id'] : ''
        const numero = typeof o['numero'] === 'string' ? o['numero'] : ''
        const descricao = typeof o['descricao'] === 'string' ? o['descricao'] : ''
        const label = [numero, descricao].filter(Boolean).join(' — ') || id
        return { id, label }
      })
      setOptions(mapped)
    } catch {
      setOptions([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  return { options, loading, reload: load }
}

/** Verifica se o controle financeiro do projeto indicado já existe
 * (rota do guard no backend — autoridade única da regra). */
export async function verificarVinculoDespesa(payload: {
  vinculo_tipo: DespesaVinculo
  vinculo_os: string | null
  vinculo_proposta: string | null
}): Promise<VinculoVerificarResponse> {
  const baseUrl = await resolveBackendBaseUrl()
  const token = pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : ''
  const res = await fetch(`${baseUrl}/backend/v1/despesas/vinculo/verificar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: token },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const txt = await res.text().catch(() => '')
    throw new Error(`Falha ao verificar o vínculo (${res.status}): ${txt.slice(0, 140)}`)
  }
  const dados = (await res.json()) as VinculoVerificarResponse
  return {
    disponivel: dados.disponivel === true,
    mensagem: typeof dados.mensagem === 'string' ? dados.mensagem : '',
    projeto_id: typeof dados.projeto_id === 'string' ? dados.projeto_id : '',
  }
}

/** Cria a despesa pela rota do guard: o backend decide se grava como
 * 'lancada' (vínculo ok / sem vínculo a projeto) ou 'pendente_vinculo'
 * (controle financeiro inexistente — dados e foto preservados).
 * A foto é anexada DEPOIS pelo fluxo normal (anexarFotoDespesa). */
export async function criarDespesaViaGuard(
  payload: DespesaCreatePayload,
): Promise<DespesaCriacaoResultado> {
  const baseUrl = await resolveBackendBaseUrl()
  const token = pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : ''
  const res = await fetch(`${baseUrl}/backend/v1/despesas/criar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: token },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const txt = await res.text().catch(() => '')
    throw new Error(`Falha ao gravar a despesa (${res.status}): ${txt.slice(0, 140)}`)
  }
  const dados = (await res.json()) as Partial<DespesaCriacaoResultado>
  if (typeof dados.id !== 'string' || !dados.id) {
    throw new Error('Resposta inválida do backend ao gravar a despesa')
  }
  return {
    id: dados.id,
    status: isStatus(dados.status) ? dados.status : 'lancada',
    pendente_vinculo: dados.pendente_vinculo === true,
    mensagem_vinculo: typeof dados.mensagem_vinculo === 'string' ? dados.mensagem_vinculo : '',
    projeto_id: typeof dados.projeto_id === 'string' ? dados.projeto_id : '',
  }
}

export interface DespesaPropostaOption {
  id: string
  label: string
}

/** Lista leve de propostas para o seletor de vínculo (campo, mobile). */
export function useDespesaPropostaOptions(): {
  options: DespesaPropostaOption[]
  loading: boolean
  reload: () => void
} {
  const [options, setOptions] = useState<DespesaPropostaOption[]>([])
  const [loading, setLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const list = await pb.collection('proposals').getList(1, 60, {
        sort: '-created',
        filter: "status != 'Descartada' && status != 'Rejeitada'",
      })
      const mapped: DespesaPropostaOption[] = list.items.map((p: Record<string, unknown>) => {
        const id = typeof p['id'] === 'string' ? p['id'] : ''
        const numero = typeof p['numero'] === 'string' ? p['numero'] : ''
        const descricao = typeof p['descricao'] === 'string' ? p['descricao'] : ''
        const label = [numero, descricao].filter(Boolean).join(' — ') || id
        return { id, label }
      })
      setOptions(mapped)
    } catch {
      setOptions([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  return { options, loading, reload: load }
}

/** Resultado da decisão do gestor (rota /backend/v1/despesas/aprovar —
 * hook expense_aprovacao.js). */
export interface DespesaDecisaoResultado {
  ok: boolean
  ja_aprovada: boolean
  despesa: {
    id: string
    status: DespesaStatus
    reembolso: boolean
    aprovada_por: string
    aprovada_em: string
  }
  projeto: { lancado: boolean; motivo: string; projetoId: string }
}

/** Decisão do gestor sobre uma despesa pendente — SEMPRE pela rota do hook
 * (a update rule da coleção só permite o dono; aprovada_por/aprovada_em/
 * reembolso são gravados no servidor). Despesa aprovada com vínculo a
 * projeto tem o custo computado idempotentemente no backend. */
export async function decidirDespesa(
  despesaId: string,
  decisao: 'aprovada' | 'rejeitada',
  reembolso: boolean,
  observacao?: string,
): Promise<DespesaDecisaoResultado> {
  const baseUrl = await resolveBackendBaseUrl()
  const token = pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : ''
  const res = await fetch(`${baseUrl}/backend/v1/despesas/aprovar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: token },
    body: JSON.stringify({
      despesa_id: despesaId,
      decisao,
      reembolso,
      observacao: typeof observacao === 'string' ? observacao : '',
    }),
  })
  if (!res.ok) {
    const txt = await res.text().catch(() => '')
    throw new Error(`Falha ao registrar a decisão (${res.status}): ${txt.slice(0, 140)}`)
  }
  const dados = (await res.json()) as Partial<DespesaDecisaoResultado>
  const despesa = isRecord(dados.despesa) ? dados.despesa : {}
  const projeto = isRecord(dados.projeto) ? dados.projeto : {}
  return {
    ok: dados.ok === true,
    ja_aprovada: dados.ja_aprovada === true,
    despesa: {
      id: typeof despesa['id'] === 'string' ? despesa['id'] : despesaId,
      status: isStatus(despesa['status']) ? despesa['status'] : decisao,
      reembolso: despesa['reembolso'] === true,
      aprovada_por: typeof despesa['aprovada_por'] === 'string' ? despesa['aprovada_por'] : '',
      aprovada_em: typeof despesa['aprovada_em'] === 'string' ? despesa['aprovada_em'] : '',
    },
    projeto: {
      lancado: projeto['lancado'] === true,
      motivo: typeof projeto['motivo'] === 'string' ? projeto['motivo'] : '',
      projetoId: typeof projeto['projetoId'] === 'string' ? projeto['projetoId'] : '',
    },
  }
}

/** Painel do gestor: despesas aguardando decisão (status lancada). */
export async function listarPendentes(): Promise<ExpenseEntry[]> {
  const list = await pb.collection('expense_entries').getList(1, 60, {
    sort: '-created',
    filter: "status = 'lancada'",
  })
  return list.items
    .map((r: Record<string, unknown>) => toExpenseEntry(r))
    .filter((e: ExpenseEntry | null): e is ExpenseEntry => e !== null)
}

/** Card do dashboard: despesas de campo APROVADAS (status aprovada). */
export async function listarDespesasAprovadas(): Promise<ExpenseEntry[]> {
  const list = await pb.collection('expense_entries').getList(1, 60, {
    sort: '-aprovada_em',
    filter: "status = 'aprovada'",
  })
  return list.items
    .map((r: Record<string, unknown>) => toExpenseEntry(r))
    .filter((e: ExpenseEntry | null): e is ExpenseEntry => e !== null)
}

/** Histórico em campo: despesas lançadas pelo usuário logado. */
export async function listarMinhasDespesas(userId: string): Promise<ExpenseEntry[]> {
  const list = await pb.collection('expense_entries').getList(1, 30, {
    sort: '-created',
    filter: `usuario = "${userId}"`,
  })
  return list.items
    .map((r: Record<string, unknown>) => toExpenseEntry(r))
    .filter((e: ExpenseEntry | null): e is ExpenseEntry => e !== null)
}
