import React, { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { CheckCircle2, Loader2, Wallet } from 'lucide-react'
import { formatCurrency } from '@/lib/formatters'
import {
  getActiveFinancialWallets,
  markInboundServiceAsPaid,
  markInvoiceServiceAsPaid,
} from '@/services/servicePaymentService'
import { ZERO_INPUTS, temDetalhamento, montarDetalhe } from '@/services/pagamentoDetalheService'
import type { PagamentoDetalheInputs } from '@/services/pagamentoDetalheService'
import PagamentoDetalheSection from '@/components/financial/PagamentoDetalheSection'
import type { FinancialWalletModel } from '@/types/erp'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'

export interface ServiceInvoicePayTarget {
  id: string
  numero: string
  fornecedorOuCliente: string
  valor: number
  tipoOrigem: 'inbound' | 'invoice'
  carteiraAtual?: string
  observacoesAtuais?: string
}

interface ServiceInvoicePayDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  target: ServiceInvoicePayTarget | null
  onSuccess?: () => void
}

export const ServiceInvoicePayDialog: React.FC<ServiceInvoicePayDialogProps> = ({
  open,
  onOpenChange,
  target,
  onSuccess,
}) => {
  const { user } = useAuth()
  const { toast } = useToast()
  const [dataPagamento, setDataPagamento] = useState<string>(() =>
    new Date().toISOString().slice(0, 10),
  )
  const [carteiras, setCarteiras] = useState<FinancialWalletModel[]>([])
  const [selectedCarteira, setSelectedCarteira] = useState<string>('')
  const [observacoes, setObservacoes] = useState<string>('')
  const [saving, setSaving] = useState(false)
  // Detalhamento do pagamento (peça 2, v0.0.982) — só na baixa de NFS-e tomada
  // (inbound), que é a que baixa despesas vinculadas no Contas a Pagar.
  const [detalheInputs, setDetalheInputs] = useState<PagamentoDetalheInputs>(ZERO_INPUTS)

  useEffect(() => {
    if (open) {
      setDataPagamento(new Date().toISOString().slice(0, 10))
      setSelectedCarteira(target?.carteiraAtual || '')
      setObservacoes(target?.observacoesAtuais || '')
      setDetalheInputs(ZERO_INPUTS)
      getActiveFinancialWallets().then((res) => {
        setCarteiras(res)
        if (!target?.carteiraAtual && res.length > 0) {
          setSelectedCarteira(res[0].id)
        }
      })
    }
  }, [open, target])

  const handleConfirm = async () => {
    if (!target) return
    if (!dataPagamento) {
      toast({
        title: 'Data obrigatória',
        description: 'Informe a data em que o pagamento foi realizado.',
        variant: 'destructive',
      })
      return
    }

    setSaving(true)
    try {
      const userName = user?.name || user?.email || 'Usuário'
      if (target.tipoOrigem === 'inbound') {
        const temDetalhe = temDetalhamento(detalheInputs)
        await markInboundServiceAsPaid(
          target.id,
          {
            dataPagamento,
            carteiraId: selectedCarteira || undefined,
            observacoes,
            detalhe: temDetalhe
              ? montarDetalhe({ valor: target.valor }, detalheInputs, {
                  id: user?.id,
                  nome: userName,
                })
              : undefined,
          },
          userName,
        )
      } else {
        await markInvoiceServiceAsPaid(
          target.id,
          {
            dataPagamento,
            carteiraId: selectedCarteira || undefined,
            observacoes,
          },
          userName,
        )
      }

      toast({
        title: 'Nota marcada como Paga!',
        description: `Nota de serviço ${target.numero} baixada com sucesso no Financeiro.`,
      })
      onOpenChange(false)
      onSuccess?.()
    } catch (err: any) {
      toast({
        title: 'Erro ao marcar pagamento',
        description: err?.message || 'Falha ao processar pagamento.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  if (!target) return null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-emerald-800 text-base">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            Marcar Nota de Serviço como Paga
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            NFS-e Nº <strong className="text-slate-800">{target.numero}</strong> &bull;{' '}
            {target.fornecedorOuCliente}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          {/* Card Resumo */}
          <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-lg flex items-center justify-between">
            <div>
              <span className="text-[10px] text-emerald-800 uppercase font-semibold">
                Valor Total da Nota
              </span>
              <div className="text-lg font-bold text-emerald-950 font-mono">
                {formatCurrency(target.valor)}
              </div>
            </div>
            <span className="text-[11px] text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded border border-emerald-300 font-semibold">
              {target.tipoOrigem === 'inbound' ? 'NFS-e Tomada' : 'NFS-e Emitida'}
            </span>
          </div>

          {/* Detalhamento do pagamento (peça 2, v0.0.982) — só para NFS-e tomada
              (inbound), que é a baixa que quita despesas no Contas a Pagar.
              Mesmo padrão v0.0.981: emissão só leitura, acréscimos/retenções
              digitáveis, valor efetivo calculado ao vivo; zero em tudo =
              payload idêntico ao de antes. */}
          {target.tipoOrigem === 'inbound' && (
            <PagamentoDetalheSection
              valorEmissao={target.valor || 0}
              inputs={detalheInputs}
              onChange={setDetalheInputs}
              idPrefix="inbound-pay"
              rotuloEfetivo="Valor efetivamente pago"
              disabled={saving}
            />
          )}

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700">Data do Pagamento *</Label>
            <Input
              type="date"
              value={dataPagamento}
              onChange={(e) => setDataPagamento(e.target.value)}
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Wallet className="h-3.5 w-3.5 text-slate-500" />
              Carteira Financeira (Origem / Destino)
            </Label>
            <select
              value={selectedCarteira}
              onChange={(e) => setSelectedCarteira(e.target.value)}
              className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
            >
              <option value="">Selecione uma carteira...</option>
              {carteiras.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome} ({c.tipo})
                </option>
              ))}
            </select>
            {target.tipoOrigem === 'inbound' && (
              <p className="text-[11px] text-slate-500">
                A conta a pagar vinculada desta nota será baixada nesta carteira.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700">Observações do Pagamento</Label>
            <Textarea
              rows={2}
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Ex.: Comprovante PIX nº 12345, banco emissor, etc."
              className="text-xs resize-none"
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={() => onOpenChange(false)}
            className="text-xs"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={saving || !dataPagamento}
            onClick={handleConfirm}
            className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
          >
            {saving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                Registrando...
              </>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                Confirmar Pagamento
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ServiceInvoicePayDialog
