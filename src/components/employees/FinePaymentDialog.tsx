import React, { useState } from 'react'
import { DollarSign, CreditCard, Calendar, FileText, UploadCloud, CheckCircle2 } from 'lucide-react'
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
import { Checkbox } from '@/components/ui/checkbox'
import { CnhFineModel } from '@/types/erp'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { registerFinePayment } from '@/services/cnhFinesService'
import { toast } from '@/hooks/use-toast'

interface FinePaymentDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  fine: CnhFineModel | null
  onSuccess: () => void
}

export function FinePaymentDialog({ open, onOpenChange, fine, onSuccess }: FinePaymentDialogProps) {
  const valorSugerido = fine ? fine.valor_final || fine.valor_original || 130.16 : 130.16
  const [dataPagamento, setDataPagamento] = useState(() => new Date().toISOString().slice(0, 10))
  const [valorPago, setValorPago] = useState<number>(valorSugerido)
  const [comprovante, setComprovante] = useState<File | null>(null)
  const [observacoes, setObservacoes] = useState('')
  const [lancarDespesaFinanceiro, setLancarDespesaFinanceiro] = useState(true)
  const [salvando, setSalvando] = useState(false)

  // Atualizar os campos quando uma nova multa for selecionada
  React.useEffect(() => {
    if (fine) {
      const sugerido = fine.valor_final || fine.valor_original || 130.16
      setValorPago(sugerido)
      setDataPagamento(new Date().toISOString().slice(0, 10))
      setObservacoes('')
      setComprovante(null)
      setLancarDespesaFinanceiro(true)
    }
  }, [fine])

  if (!fine) return null

  const handleSalvar = async () => {
    if (!dataPagamento) {
      toast({
        title: 'Data Obrigatória',
        description: 'Informe a data do pagamento da multa.',
        variant: 'destructive',
      })
      return
    }

    if (!valorPago || valorPago <= 0) {
      toast({
        title: 'Valor Inválido',
        description: 'Informe um valor pago maior que zero.',
        variant: 'destructive',
      })
      return
    }

    setSalvando(true)
    try {
      await registerFinePayment({
        fineId: fine.id,
        dataPagamento,
        valorPago,
        comprovante,
        observacoes,
        lancarComoDespesaFinanceiro: lancarDespesaFinanceiro,
        fineRecord: fine,
      })

      toast({
        title: 'Pagamento e Baixa Registrados',
        description: `Multa do auto ${fine.numero_auto} marcada como paga com sucesso${
          lancarDespesaFinanceiro ? ' e lançada nas despesas do Financeiro.' : '.'
        }`,
      })

      onSuccess()
      onOpenChange(false)
    } catch (err: any) {
      console.error('Erro ao baixar multa:', err)
      toast({
        title: 'Erro na Baixa',
        description: err?.message || 'Falha ao registrar baixa da multa.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
              <DollarSign className="h-5 w-5" />
            </span>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900">
                Registrar Pagamento e Baixa da Multa
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Auto: <strong className="font-mono text-slate-800">{fine.numero_auto}</strong> •
                Placa: <strong className="font-mono">{fine.veiculo_placa || 'Sem placa'}</strong>
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-3.5 text-xs py-1">
          {/* Informações da Multa */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
            <div className="flex justify-between items-center">
              <span className="text-slate-500">Colaborador:</span>
              <span className="font-semibold text-slate-800">
                {fine.expand?.funcionario?.nome || 'Não vinculado'}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500">Valor Notificado:</span>
              <span className="font-mono text-slate-700">
                {formatCurrency(fine.valor_original || 0)}
              </span>
            </div>
            {fine.multa_dobrada && (
              <div className="flex justify-between items-center text-rose-700 font-semibold">
                <span>Multa em Dobro (PJ sem indicação):</span>
                <span className="font-mono">{formatCurrency(fine.valor_final || 0)}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Data do Pagamento *</Label>
              <Input
                type="date"
                value={dataPagamento}
                onChange={(e) => setDataPagamento(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Valor Pago (R$) *</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={valorPago}
                onChange={(e) => setValorPago(parseFloat(e.target.value) || 0)}
                className="h-9 text-xs font-mono font-bold"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold text-slate-700">
              Comprovante de Pagamento (PDF ou Imagem)
            </Label>
            <Input
              type="file"
              accept="application/pdf,image/*"
              onChange={(e) => setComprovante(e.target.files?.[0] || null)}
              className="text-xs"
            />
          </div>

          {/* Integração com Financeiro */}
          <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl space-y-1.5">
            <div className="flex items-start gap-2">
              <Checkbox
                id="lancar-despesa"
                checked={lancarDespesaFinanceiro}
                onCheckedChange={(checked) => setLancarDespesaFinanceiro(!!checked)}
                className="mt-0.5"
              />
              <label
                htmlFor="lancar-despesa"
                className="text-xs text-blue-950 font-medium cursor-pointer"
              >
                Lançar automaticamente como despesa no Módulo Financeiro (Categoria "Transporte")
              </label>
            </div>
            <p className="text-[10px] text-blue-800/80 pl-6">
              Facilita o fluxo de caixa da empresa ao manter o histórico unificado nas Despesas
              pagas.
            </p>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold text-slate-700">Observações da Baixa</Label>
            <Textarea
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Ex: Pago via Pix com desconto de 20% do órgão autuador..."
              rows={2}
              className="text-xs resize-none"
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={salvando}
            className="text-xs"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={handleSalvar}
            disabled={salvando}
            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
          >
            <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
            {salvando ? 'Gravando Baixa...' : 'Confirmar Pagamento e Baixar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
