import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ServiceOrderModel } from '@/types/erp'
import {
  BillingScope,
  ExtractedBillableItem,
  extractOsBillableItems,
  filterItemsByBillingScope,
  createInvoiceFromOS,
} from '@/services/serviceOrderInvoiceService'
import { formatCurrency } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { BotaoAcao } from '@/components/common/BotaoAcao'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Receipt,
  Loader2,
  Wrench,
  Package,
  Layers,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
} from 'lucide-react'

interface GenerateInvoiceFromOsModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  order: ServiceOrderModel | null
  onSuccess?: (invoiceNumber: string) => void
}

export const GenerateInvoiceFromOsModal: React.FC<GenerateInvoiceFromOsModalProps> = ({
  open,
  onOpenChange,
  order,
  onSuccess,
}) => {
  const { user } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()

  const [scope, setScope] = useState<BillingScope>('ambos')
  const [loading, setLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [dataVencimento, setDataVencimento] = useState(
    new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  )

  const [extractedItems, setExtractedItems] = useState<ExtractedBillableItem[]>([])
  const [valorFrete, setValorFrete] = useState<number>(0)
  const [hasProdutos, setHasProdutos] = useState(false)
  const [hasServicos, setHasServicos] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !order?.id) {
      setExtractedItems([])
      setValorFrete(0)
      setLoadError(null)
      return
    }

    let isMounted = true
    setLoading(true)
    setLoadError(null)

    extractOsBillableItems(order.id)
      .then((res) => {
        if (!isMounted) return
        setExtractedItems(res.items)
        setValorFrete(res.valorFrete || 0)
        setHasProdutos(res.hasProdutos)
        setHasServicos(res.hasServicos)
        setScope(res.sugeridoScope)
      })
      .catch((err) => {
        if (!isMounted) return
        console.error('[GenerateInvoiceFromOsModal] Erro ao extrair itens:', err)
        setLoadError(err?.message || 'Erro ao carregar itens da OS.')
      })
      .finally(() => {
        if (isMounted) setLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [open, order?.id])

  if (!order) return null

  const activeItems = filterItemsByBillingScope(extractedItems, scope)
  const totalProdutos = activeItems
    .filter((it) => it.tipo === 'produto')
    .reduce((acc, it) => acc + it.subtotal, 0)
  const totalServicos = activeItems
    .filter((it) => it.tipo === 'servico')
    .reduce((acc, it) => acc + it.subtotal, 0)
  // Se o escopo for 'servicos' apenas, o frete de materiais não é computado na fatura de serviços
  const freteAtivo = scope === 'servicos' ? 0 : valorFrete
  const totalFinal = totalProdutos + totalServicos + freteAtivo

  const handleGenerate = async () => {
    if (!order.cliente) {
      toast({
        title: 'Atenção',
        description: 'Esta OS não possui cliente cadastrado.',
        variant: 'destructive',
      })
      return
    }

    if (activeItems.length === 0) {
      toast({
        title: 'Nenhum item selecionado',
        description: 'Não há itens faturáveis para o escopo escolhido.',
        variant: 'destructive',
      })
      return
    }

    setCreating(true)
    try {
      const result = await createInvoiceFromOS({
        osId: order.id,
        scope,
        userId: user?.id,
        userName: user?.name || user?.email,
        dataVencimento,
        items: extractedItems,
      })

      toast({
        title: 'Fatura Gerada com Sucesso!',
        description: result.message,
      })

      onOpenChange(false)
      if (onSuccess) {
        onSuccess(result.invoice.numero)
      }
      navigate('/financeiro/faturas')
    } catch (err: any) {
      toast({
        title: 'Erro ao Gerar Fatura',
        description: err?.message || 'Falha ao processar faturamento da OS.',
        variant: 'destructive',
      })
    } finally {
      setCreating(false)
    }
  }

  const handleOpenDetailedForm = () => {
    onOpenChange(false)
    navigate(`/financeiro/faturas/novo?origem=os&osId=${order.id}&scope=${scope}`)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[92vh] flex flex-col p-0 overflow-hidden">
        <DialogHeader className="p-4 sm:p-5 border-b border-slate-100 bg-slate-50/60 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-teal-100 text-teal-800">
              <Receipt className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                Faturar Ordem de Serviço {order.numero}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Puxa itens executados e materiais aplicados, calcula totais e aplica a regra fiscal.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 text-xs">
          {/* Card Resumo do Cliente e OS */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-700">
            <div>
              <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                Cliente
              </span>
              <strong className="text-slate-900 text-xs">
                {order.expand?.cliente?.nome_razao || 'Não identificado'}
              </strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                Descrição da OS
              </span>
              <span className="truncate block" title={order.descricao}>
                {order.descricao || 'Atendimento técnico'}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                Status Atual da OS
              </span>
              <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[10px] mt-0.5">
                {order.status}
              </Badge>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                Vencimento da Fatura
              </span>
              <Input
                type="date"
                value={dataVencimento}
                onChange={(e) => setDataVencimento(e.target.value)}
                className="h-7 text-xs mt-0.5"
              />
            </div>
          </div>

          {/* Seletor de Escopo Fiscal: Ambos, Serviços ou Produtos */}
          <div className="space-y-2">
            <Label className="text-xs font-semibold text-slate-800">
              Escolha o que deseja faturar desta OS:
            </Label>
            <RadioGroup
              value={scope}
              onValueChange={(v: BillingScope) => setScope(v)}
              className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
            >
              <div
                className={`p-3 rounded-lg border cursor-pointer transition-all ${
                  scope === 'ambos'
                    ? 'bg-purple-50/80 border-purple-500 ring-1 ring-purple-500'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
                onClick={() => setScope('ambos')}
              >
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="ambos" id="m-scope-ambos" />
                  <Label
                    htmlFor="m-scope-ambos"
                    className="text-xs font-bold text-purple-950 cursor-pointer flex items-center gap-1"
                  >
                    <Layers className="h-3.5 w-3.5 text-purple-700" />
                    Ambos (Misto)
                  </Label>
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5 pl-6 leading-tight">
                  Gera <strong>duas notas separadas</strong>: NF-e Materiais + NFS-e Serviços.
                </p>
              </div>

              <div
                className={`p-3 rounded-lg border cursor-pointer transition-all ${
                  scope === 'servicos'
                    ? 'bg-blue-50/80 border-blue-500 ring-1 ring-blue-500'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
                onClick={() => setScope('servicos')}
              >
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="servicos" id="m-scope-servicos" />
                  <Label
                    htmlFor="m-scope-servicos"
                    className="text-xs font-bold text-blue-950 cursor-pointer flex items-center gap-1"
                  >
                    <Wrench className="h-3.5 w-3.5 text-blue-700" />
                    Apenas Serviços
                  </Label>
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5 pl-6 leading-tight">
                  Mão de obra e serviços prestados. Emite unicamente a <strong>NFS-e</strong>.
                </p>
              </div>

              <div
                className={`p-3 rounded-lg border cursor-pointer transition-all ${
                  scope === 'produtos'
                    ? 'bg-amber-50/80 border-amber-500 ring-1 ring-amber-500'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
                onClick={() => setScope('produtos')}
              >
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="produtos" id="m-scope-produtos" />
                  <Label
                    htmlFor="m-scope-produtos"
                    className="text-xs font-bold text-amber-950 cursor-pointer flex items-center gap-1"
                  >
                    <Package className="h-3.5 w-3.5 text-amber-700" />
                    Apenas Produtos
                  </Label>
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5 pl-6 leading-tight">
                  Materiais e peças consumidas. Emite unicamente a <strong>NF-e</strong>.
                </p>
              </div>
            </RadioGroup>
          </div>

          {/* Alerta da regra fiscal estabelecida */}
          <div className="p-2.5 rounded-lg border bg-slate-50 text-[11px] text-slate-600 flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-slate-800">
                Regra Fiscal Automática (Focus NFe Produção):
              </span>
              <p className="text-slate-600 leading-relaxed mt-0.5">
                {scope === 'ambos' &&
                  'Fatura/OS com produtos e serviços gera dois desdobramentos independentes para garantir a conformidade fiscal: NFS-e de serviço e NF-e de materiais.'}
                {scope === 'servicos' &&
                  'Será faturada a mão de obra técnica executada na OS, direcionada para NFS-e.'}
                {scope === 'produtos' &&
                  'Serão faturados exclusivamente os componentes e materiais consumidos, direcionados para NF-e de materiais.'}
              </p>
            </div>
          </div>

          {/* Destaque do Frete caso existente */}
          {valorFrete > 0 && (
            <div className="p-3 rounded-lg border border-teal-200 bg-teal-50/80 text-teal-900 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold flex items-center gap-1.5 text-xs">
                  <Package className="h-4 w-4 text-teal-700" />
                  Frete (campo próprio da nota fiscal):
                </span>
                <span className="font-mono font-bold text-sm text-teal-800">
                  {formatCurrency(valorFrete)}
                </span>
              </div>
              <p className="text-[11px] text-teal-700 leading-tight">
                Item de frete da proposta/OS convertido para o campo dedicado de frete da fatura.
                Não vira item com NCM/CFOP, atendendo estritamente à legislação fiscal.
              </p>
            </div>
          )}

          {/* Tabela de Itens Puxados da OS */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800 text-xs flex items-center gap-1.5">
                Itens Puxados da OS ({activeItems.length})
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-600" />}
              </span>
              {activeItems.length > 0 && (
                <span className="text-[11px] text-slate-500">
                  {activeItems.filter((i) => i.tipo === 'produto').length} produto(s) •{' '}
                  {activeItems.filter((i) => i.tipo === 'servico').length} serviço(s)
                </span>
              )}
            </div>

            {loading ? (
              <div className="py-8 text-center text-slate-400 bg-slate-50 rounded border border-dashed border-slate-200">
                <Loader2 className="h-5 w-5 animate-spin mx-auto mb-1 text-teal-700" />
                Carregando apontamentos e materiais da OS...
              </div>
            ) : loadError ? (
              <div className="p-3 bg-rose-50 text-rose-700 rounded border border-rose-200 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{loadError}</span>
              </div>
            ) : activeItems.length === 0 ? (
              <div className="p-4 text-center bg-amber-50/70 border border-amber-200 rounded text-amber-800 text-xs">
                Nenhum item encontrado para o escopo selecionado ({scope}).
              </div>
            ) : (
              <div className="border border-slate-200 rounded-lg overflow-hidden max-h-52 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-600 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2">Tipo</th>
                      <th className="px-3 py-2">Descrição do Item</th>
                      <th className="px-3 py-2 text-center">Qtd</th>
                      <th className="px-3 py-2 text-right">Unitário</th>
                      <th className="px-3 py-2 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {activeItems.map((it, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/80">
                        <td className="px-3 py-2 whitespace-nowrap">
                          {it.tipo === 'produto' ? (
                            <Badge className="bg-amber-100 text-amber-800 text-[10px] border border-amber-300">
                              Produto
                            </Badge>
                          ) : (
                            <Badge className="bg-blue-100 text-blue-800 text-[10px] border border-blue-300">
                              Serviço
                            </Badge>
                          )}
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-800">
                          <div>{it.nome}</div>
                          {it.tipo === 'produto' ? (
                            it.ncm ? (
                              <span className="text-[10px] text-amber-700 font-mono block">
                                NCM: {it.ncm} • CFOP: {it.cfop || '5.102'}
                              </span>
                            ) : null
                          ) : it.lc116 || it.codigo_municipal ? (
                            <span className="text-[10px] text-blue-700 font-mono block">
                              {it.lc116 ? `LC 116: ${it.lc116}` : ''}
                              {it.codigo_municipal ? ` • Cód. Mun: ${it.codigo_municipal}` : ''}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 text-center font-mono">{it.quantidade}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-600">
                          {formatCurrency(it.preco)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">
                          {formatCurrency(it.subtotal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Totais do Faturamento */}
          <div className="p-3 bg-slate-900 text-white rounded-lg flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-4 text-xs">
              {scope === 'ambos' && (
                <>
                  <div>
                    <span className="text-[10px] text-amber-300 block uppercase">
                      Produtos (NF-e)
                    </span>
                    <span className="font-mono font-semibold">{formatCurrency(totalProdutos)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-blue-300 block uppercase">
                      Serviços (NFS-e)
                    </span>
                    <span className="font-mono font-semibold">{formatCurrency(totalServicos)}</span>
                  </div>
                  {freteAtivo > 0 && (
                    <div>
                      <span className="text-[10px] text-teal-300 block uppercase">
                        Frete (NF-e)
                      </span>
                      <span className="font-mono font-semibold">{formatCurrency(freteAtivo)}</span>
                    </div>
                  )}
                </>
              )}
              {scope === 'produtos' && freteAtivo > 0 && (
                <div>
                  <span className="text-[10px] text-teal-300 block uppercase">Frete (NF-e)</span>
                  <span className="font-mono font-semibold">{formatCurrency(freteAtivo)}</span>
                </div>
              )}
            </div>
            <div className="text-right">
              <span className="text-[10px] text-teal-300 uppercase block font-semibold">
                Total da Fatura
              </span>
              <span className="text-lg font-bold font-mono text-teal-300">
                {formatCurrency(totalFinal)}
              </span>
            </div>
          </div>
        </div>

        <DialogFooter className="p-3 sm:p-4 border-t border-slate-100 bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-2 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleOpenDetailedForm}
            className="text-xs text-slate-600 hover:text-teal-700 w-full sm:w-auto"
            title="Abrir no formulário de edição com todos os campos fiscais"
          >
            <ExternalLink className="h-3.5 w-3.5 mr-1" />
            Abrir Formulário Completo
          </Button>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={creating}
              className="text-xs"
            >
              Cancelar
            </Button>
            <BotaoAcao
              estado={creating ? 'executada' : 'disponivel'}
              labelDisponivel="Gerar Fatura da OS"
              labelExecutada="Fatura Gerada ✓"
              iconDisponivel={<Receipt className="h-3.5 w-3.5 mr-1.5" />}
              variantDisponivel="default"
              className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold shadow-xs"
              onClick={handleGenerate}
              loading={creating}
              disabled={creating || loading || activeItems.length === 0}
            />
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
