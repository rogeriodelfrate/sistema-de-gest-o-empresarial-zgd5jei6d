import React, { useEffect, useState } from 'react'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Building2, Info } from 'lucide-react'
import { listProjects, createCostEntry } from '@/services/projectCostService'
import { formatCurrency } from '@/lib/formatters'
import { ProjectModel } from '@/types/erp'

export type ProjectAllocationMode = 'nenhum' | 'nota_inteira' | 'por_item'

export interface AllocationCandidateItem {
  codigo: string
  descricao: string
  unidade?: string
  quantidade: number
  preco_unitario: number
  subtotal: number
  produto_id?: string
  produto_nome?: string
}

export interface ItemAllocation {
  projetoId: string
  quantidade: number
}

export interface ProjectAllocationConfig {
  mode: ProjectAllocationMode
  projetoId: string
  itens: Record<number, ItemAllocation>
}

export function emptyProjectAllocationConfig(): ProjectAllocationConfig {
  return { mode: 'nenhum', projetoId: '', itens: {} }
}

/**
 * Valida a alocação antes de gravar a nota.
 * Regra do usuário: item só pode ser alocado a projeto se estiver vinculado a
 * um produto do catálogo (produto_id presente). Sem o vínculo, retorna erro e
 * a nota não é lançada até a correção.
 */
export function validateProjectAllocation(
  config: ProjectAllocationConfig,
  itens: AllocationCandidateItem[],
): string | null {
  if (config.mode === 'nenhum') return null
  if (!config.projetoId) {
    return 'Selecione o projeto/obra para alocar o custo da nota.'
  }
  if (config.mode === 'por_item') {
    const idxs = Object.keys(config.itens)
    if (idxs.length === 0) {
      return 'Modo "por item" escolhido: indique pelo menos um item a alocar ao projeto.'
    }
    for (const idxStr of idxs) {
      const idx = Number(idxStr)
      const aloc = config.itens[idx]
      const it = itens[idx]
      if (!it) return `Item ${idx + 1} não encontrado na nota.`
      if (!aloc.projetoId) {
        return `Item "${it.descricao}": selecione o projeto de destino.`
      }
      if (!it.produto_id) {
        return `Item "${it.descricao}" NÃO está vinculado a um produto do catálogo. Vincule o item a um produto antes de alocá-lo a um projeto.`
      }
      if (!aloc.quantidade || aloc.quantidade <= 0) {
        return `Item "${it.descricao}": informe a quantidade a alocar.`
      }
      if (aloc.quantidade > it.quantidade) {
        return `Item "${it.descricao}": quantidade a alocar (${aloc.quantidade}) maior que a quantidade da nota (${it.quantidade}).`
      }
    }
  }
  return null
}

/**
 * Grava as alocações em project_cost_entries (camada própria — NÃO cria despesa;
 * a despesa no Financeiro já nasce da entrada da nota via syncInboundPurchaseExpense).
 * Idempotência: se a nota já possui alocação ATIVA gravada, não cria de novo
 * (reconferir a mesma nota com o mesmo projeto não duplica nada).
 * Usado tanto na criação quanto na RECONFERÊNCIA de nota já existente.
 */
export async function applyProjectAllocations(opts: {
  config: ProjectAllocationConfig
  itens: AllocationCandidateItem[]
  notaFiscalId: string
  numeroNota: string
  userId?: string
  valorTotalNota: number
  dataNota?: string
}): Promise<number> {
  const { config, itens, notaFiscalId, numeroNota, userId, valorTotalNota, dataNota } = opts
  if (config.mode === 'nenhum' || !notaFiscalId) return 0

  // Idempotência: já existe alocação ativa para esta nota — não reprocessa.
  const existentes = await countActiveAllocationsForInvoice(notaFiscalId)
  if (existentes > 0) return 0

  const dataBase = dataNota || `${new Date().toISOString().slice(0, 10)} 00:00:00.000Z`
  let criadas = 0

  if (config.mode === 'nota_inteira') {
    await createCostEntry(
      {
        projeto: config.projetoId,
        tipo: 'material_nf',
        descricao: `Nota de compra ${numeroNota} (nota inteira) alocada ao projeto`,
        data: dataBase,
        valor: Number(valorTotalNota) || 0,
        categoria: 'Materiais NF',
        nota_fiscal: notaFiscalId,
        consumo_direto: true,
        registrado_por: userId,
        observacoes: `marcador:alocacao_nf:${notaFiscalId}; modo:nota_inteira`,
      },
      userId,
    )
    criadas++
  } else {
    for (const idxStr of Object.keys(config.itens)) {
      const idx = Number(idxStr)
      const aloc = config.itens[idx]
      const it = itens[idx]
      if (!it || !it.produto_id || !aloc.quantidade) continue
      const valor = Math.round(aloc.quantidade * (Number(it.preco_unitario) || 0) * 100) / 100
      if (valor <= 0) continue
      await createCostEntry(
        {
          projeto: aloc.projetoId,
          tipo: 'material_nf',
          descricao: `Material NF ${numeroNota}: ${it.descricao}`,
          data: dataBase,
          valor,
          categoria: 'Materiais NF',
          nota_fiscal: notaFiscalId,
          item_nf_codigo: it.codigo,
          item_nf_descricao: it.descricao,
          quantidade_alocada: aloc.quantidade,
          unidade_medida: it.unidade || '',
          valor_unitario: Number(it.preco_unitario) || 0,
          consumo_direto: true,
          registrado_por: userId,
          observacoes: `marcador:alocacao_nf:${notaFiscalId}; item:${idx + 1}`,
        },
        userId,
      )
      criadas++
    }
  }
  return criadas
}

/**
 * Busca alocações ATIVAS da nota (anuladas por cancelamento não contam).
 * Idempotência por marcador — mesma verificação do caminho de criação.
 */
export async function countActiveAllocationsForInvoice(notaFiscalId: string): Promise<number> {
  try {
    const { default: pb } = await import('@/lib/pocketbase/client')
    const lista = await pb.collection('project_cost_entries').getFullList({
      filter: `nota_fiscal = "${notaFiscalId}" && (status = "" || status != "anulado")`,
      fields: 'id',
    })
    return lista.length
  } catch {
    return 0
  }
}

interface Props {
  config: ProjectAllocationConfig
  onChange: (config: ProjectAllocationConfig) => void
  itens: AllocationCandidateItem[]
  valorTotalNota: number
}

export function ProjectAllocationSection({ config, onChange, itens, valorTotalNota }: Props) {
  const [projects, setProjects] = useState<ProjectModel[]>([])

  useEffect(() => {
    let alive = true
    listProjects()
      .then((p) => {
        if (alive) setProjects(p)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  const projetosAbertos = projects.filter(
    (p) => p.status !== 'concluido' && p.status !== 'cancelado',
  )

  const setItemAlloc = (idx: number, patch: Partial<ItemAllocation>) => {
    const atual = config.itens[idx] || { projetoId: '', quantidade: 0 }
    onChange({
      ...config,
      itens: { ...config.itens, [idx]: { ...atual, ...patch } },
    })
  }

  const itensComProduto = itens.filter((it) => it.produto_id).length

  return (
    <div className="rounded-md border border-emerald-200 bg-emerald-50/50 p-3 space-y-3">
      <div className="flex items-center gap-2">
        <Building2 className="h-4 w-4 text-emerald-800" />
        <Label className="text-xs font-bold text-emerald-900">
          Alocação de Custo a Projeto / Obra
        </Label>
      </div>

      <RadioGroup
        value={config.mode}
        onValueChange={(val) =>
          onChange({
            ...config,
            mode: val as ProjectAllocationMode,
            itens: val === 'por_item' ? config.itens : {},
          })
        }
        className="flex flex-col sm:flex-row gap-2"
      >
        <div className="flex items-center space-x-2">
          <RadioGroupItem value="nenhum" id="alloc-nenhum" />
          <Label htmlFor="alloc-nenhum" className="text-xs cursor-pointer font-normal">
            Sem alocação
          </Label>
        </div>
        <div className="flex items-center space-x-2">
          <RadioGroupItem value="nota_inteira" id="alloc-inteira" />
          <Label htmlFor="alloc-inteira" className="text-xs cursor-pointer font-normal">
            Nota inteira ({formatCurrency(valorTotalNota)})
          </Label>
        </div>
        <div className="flex items-center space-x-2">
          <RadioGroupItem value="por_item" id="alloc-item" />
          <Label htmlFor="alloc-item" className="text-xs cursor-pointer font-normal">
            Por item (com quantidade)
          </Label>
        </div>
      </RadioGroup>

      {config.mode !== 'nenhum' && (
        <div className="space-y-1">
          <Label className="text-[11px] font-semibold text-emerald-800">
            Projeto / Obra {config.mode === 'nota_inteira' ? '*' : ''}
          </Label>
          <Select
            value={config.projetoId}
            onValueChange={(val) => onChange({ ...config, projetoId: val })}
          >
            <SelectTrigger className="h-8 text-xs bg-white">
              <SelectValue placeholder="Selecione o projeto aberto" />
            </SelectTrigger>
            <SelectContent>
              {projetosAbertos.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.codigo ? `${p.codigo} — ` : ''}
                  {p.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {config.mode === 'por_item' && (
        <div className="space-y-2">
          <div className="text-[11px] text-emerald-800 flex items-start gap-1.5">
            <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            <span>
              Só é possível alocar itens já vinculados a um produto do catálogo ({itensComProduto}{' '}
              de {itens.length} itens vinculados). Itens sem vínculo serão bloqueados com erro.
            </span>
          </div>
          <div className="border rounded-md bg-white overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b">
                <tr>
                  <th className="px-2 py-1.5">Item</th>
                  <th className="px-2 py-1.5 w-24 text-center">Qtd a alocar</th>
                  <th className="px-2 py-1.5 w-40">Projeto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {itens.map((it, idx) => (
                  <tr key={idx} className={it.produto_id ? '' : 'bg-rose-50/60'}>
                    <td className="px-2 py-1.5">
                      <div className="font-semibold text-slate-800 truncate max-w-56">
                        {it.descricao}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {it.quantidade} {it.unidade || ''} × {formatCurrency(it.preco_unitario)}
                        {it.produto_id ? '' : ' — SEM VÍNCULO DE PRODUTO'}
                      </div>
                    </td>
                    <td className="px-2 py-1.5">
                      <Input
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        value={config.itens[idx]?.quantidade ?? ''}
                        onChange={(e) =>
                          setItemAlloc(idx, { quantidade: parseFloat(e.target.value) || 0 })
                        }
                        disabled={!it.produto_id}
                        className="h-7 text-xs font-mono text-center"
                        aria-label={`Quantidade a alocar do item ${it.descricao}`}
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <Select
                        value={config.itens[idx]?.projetoId || ''}
                        onValueChange={(val) => setItemAlloc(idx, { projetoId: val })}
                        disabled={!it.produto_id}
                      >
                        <SelectTrigger className="h-7 text-xs bg-white">
                          <SelectValue placeholder="—" />
                        </SelectTrigger>
                        <SelectContent>
                          {projetosAbertos.map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.codigo ? `${p.codigo} — ` : ''}
                              {p.nome}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
