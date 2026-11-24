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

export const DESPESA_VINCULOS = ['os', 'operacional', 'administrativo', 'outro'] as const
export type DespesaVinculo = (typeof DESPESA_VINCULOS)[number]

export const DESPESA_STATUS = ['lancada', 'conferida', 'aprovada', 'rejeitada'] as const
export type DespesaStatus = (typeof DESPESA_STATUS)[number]

export interface DespesaVinculoData {
  tipo: DespesaVinculo
  osId: string | null
  osLabel: string | null
  outroTexto: string | null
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
  vinculo_outro_texto: string
  comprovante_foto: string
  comprovante_leitura_json: string | null
  status: DespesaStatus
  created: string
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

/** Payload de gravação — exatamente os campos da coleção. */
export interface DespesaCreatePayload {
  categoria: DespesaCategoria
  descricao: string
  valor: number
  data_despesa: string
  vinculo_tipo: DespesaVinculo
  vinculo_os: string | null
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
    vinculo_outro_texto: str(raw['vinculo_outro_texto']),
    comprovante_foto: str(raw['comprovante_foto']),
    comprovante_leitura_json: optStr(raw['comprovante_leitura_json']),
    status: isStatus(status) ? status : 'lancada',
    created: str(raw['created']),
  }
}

/** URL do arquivo de foto do comprovante (coleção expense_entries). */
export function comprovanteFotoUrl(entry: ExpenseEntry): string {
  return pb.files.getUrl(entry as unknown as Record<string, unknown>, entry.comprovante_foto, {
    thumb: '200x200',
  })
}

/** Lê um comprovante por foto usando o agente nativo Leitor de Comprovantes.
 * A foto DEVE estar anexada ao registro (expense comprovante_foto) — a rota
 * lê pela URL pública do arquivo. */
export async function lerComprovanteDespesa(entryId: string): Promise<LeituraComprovante> {
  const baseUrl = await resolveBackendBaseUrl()
  const token = pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : ''
  const res = await fetch(`${baseUrl}/backend/v1/despesas/comprovante/ler`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: token,
    },
    body: JSON.stringify({ despesa_id: entryId, force: true }),
  })
  if (!res.ok) {
    const txt = await res.text().catch(() => '')
    throw new Error(`Falha na leitura (${res.status}): ${txt.slice(0, 140)}`)
  }
  const dados = (await res.json()) as ComprovanteLerResponse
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
