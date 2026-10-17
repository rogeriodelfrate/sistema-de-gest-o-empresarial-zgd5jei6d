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
import { Calendar, Plus, Trash2, AlertTriangle, Loader2 } from 'lucide-react'
import { formatCurrency } from '@/lib/formatters'
import {
  scheduleInboundServicePayment,
  scheduleInvoiceServicePayment,
  type PaymentScheduleItem,
} from '@/services/servicePaymentService'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'

export interface ServiceInvoiceScheduleTarget {
  id: string
  numero: string
  fornecedorOuCliente: string
  valor: number
  tipoOrigem: 'inbound' | 'invoice'
  parcelasIniciais?: PaymentScheduleItem[]
}

interface ServiceInvoiceScheduleDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  target: ServiceInvoiceScheduleTarget | null
  onSuccess?: () => void
}

export const ServiceInvoiceScheduleDialog: React.FC<ServiceInvoiceScheduleDialogProps> = ({
  open,
  onOpenChange,
  target,
  onSuccess,
}) => {
  const { user } = useAuth()
  const { toast } = useToast()
  const [parcelas, setParcelas] = useState<PaymentScheduleItem[]>([])
  const [numParcelasInput, setNumParcelasInput] = useState<number>(1)
  const [saving, setSaving] = useState(false)

  // Inicializa parcelas ao abrir
  useEffect(() => {
    if (open && target) {
      if (target.parcelasIniciais && target.parcelasIniciais.length > 0) {
        setParcelas(
          target.parcelasIniciais.map((p, idx) => ({
            numero: p.numero || idx + 1,
            vencimento: p.vencimento ? p.vencimento.split('T')[0] : '',
            valor: Number(p.valor) || 0,
            pago: Boolean(p.pago),
            observacao: p.observacao || '',
          })),
        )
        setNumParcelasInput(target.parcelasIniciais.length)
      } else {
        // Gera 1 parcela padrão com vencimento daqui a 30 dias e valor total da nota
        const today = new Date()
        const defaultDue = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 10)
        setParcelas([
          {
            numero: 1,
            vencimento: defaultDue,
            valor: target.valor,
            pago: false,
            observacao: 'Parcela única',
          },
        ])
        setNumParcelasInput(1)
      }
    }
  }, [open, target])

  const somaParcelas = parcelas.reduce((acc, p) => acc + (Number(p.valor) || 0), 0)
  const diferenca = Number((somaParcelas - (target?.valor || 0)).toFixed(2))
  const temDivergencia = Math.abs(diferenca) >= 0.05

  // Gerador rápido de N parcelas iguais
  const handleGerarParcelas = (totalParcelas: number) => {
    if (!target || totalParcelas < 1) return
    const count = Math.min(Math.max(1, totalParcelas), 36)
    const valorBase = Math.floor((target.valor / count) * 100) / 100
    const sobra = Number((target.valor - valorBase * count).toFixed(2))

    const novas: PaymentScheduleItem[] = []
    const now = new Date()

    for (let i = 0; i < count; i++) {
      const dueDate = new Date(now)
      dueDate.setMonth(dueDate.getMonth() + (i + 1))
      // Última parcela absorve os centavos de arredondamento
      const val = i === count - 1 ? Number((valorBase + sobra).toFixed(2)) : valorBase
      novas.push({
        numero: i + 1,
        vencimento: dueDate.toISOString().slice(0, 10),
        valor: val,
        pago: false,
        observacao: `Parcela ${i + 1}/${count}`,
      })
    }
    setParcelas(novas)
  }

  const handleUpdateParcela = (
    index: number,
    field: keyof PaymentScheduleItem,
    value: string | number | boolean,
  ) => {
    setParcelas((prev) => {
      const copy = [...prev]
      copy[index] = { ...copy[index], [field]: value }
      return copy
    })
  }

  const handleAddParcela = () => {
    const nextNum = parcelas.length + 1
    const lastDate = parcelas[parcelas.length - 1]?.vencimento
    let newDate = new Date().toISOString().slice(0, 10)
    if (lastDate) {
      const d = new Date(lastDate)
      d.setMonth(d.getMonth() + 1)
      newDate = d.toISOString().slice(0, 10)
    }

    const valorSobra = Math.max(0, Number(((target?.valor || 0) - somaParcelas).toFixed(2)))
    setParcelas((prev) => [
      ...prev,
      {
        numero: nextNum,
        vencimento: newDate,
        valor: valorSobra,
        pago: false,
        observacao: `Parcela ${nextNum}`,
      },
    ])
  }

  const handleRemoveParcela = (index: number) => {
    setParcelas((prev) =>
      prev.filter((_, idx) => idx !== index).map((p, idx) => ({ ...p, numero: idx + 1 })),
    )
  }

  const handleConfirm = async () => {
    if (!target) return
    if (parcelas.length === 0) {
      toast({
        title: 'Adicione ao menos 1 parcela',
        variant: 'destructive',
      })
      return
    }

    const semVencimento = parcelas.some((p) => !p.vencimento)
    if (semVencimento) {
      toast({
        title: 'Vencimento obrigatório',
        description: 'Informe a data de vencimento de todas as parcelas.',
        variant: 'destructive',
      })
      return
    }

    const semValor = parcelas.some((p) => (Number(p.valor) || 0) <= 0)
    if (semValor) {
      toast({
        title: 'Valor inválido',
        description: 'Todas as parcelas devem ter valor positivo.',
        variant: 'destructive',
      })
      return
    }

    setSaving(true)
    try {
      const userName = user?.name || user?.email || 'Usuário'
      if (target.tipoOrigem === 'inbound') {
        await scheduleInboundServicePayment(
          target.id,
          {
            parcelas,
          },
          userName,
        )
      } else {
        await scheduleInvoiceServicePayment(
          target.id,
          {
            parcelas,
          },
          userName,
        )
      }

      toast({
        title: 'Pagamento Programado com Sucesso!',
        description: `${parcelas.length} parcela(s) agendada(s) para a nota de serviço ${target.numero}.`,
      })
      onOpenChange(false)
      onSuccess?.()
    } catch (err: any) {
      toast({
        title: 'Erro ao programar pagamento',
        description: err?.message || 'Falha ao salvar programação.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  if (!target) return null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-indigo-900 text-base">
            <Calendar className="h-5 w-5 text-indigo-700" />
            Programar Pagamento / Vencimentos da Nota de Serviço
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            NFS-e Nº <strong className="text-slate-800">{target.numero}</strong> &bull;{' '}
            {target.fornecedorOuCliente} &bull; Total:{' '}
            <strong className="text-indigo-900 font-mono font-bold">
              {formatCurrency(target.valor)}
            </strong>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          {/* Gerador Rápido de Parcelas */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2">
              <Label className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                Dividir em:
              </Label>
              <Input
                type="number"
                min={1}
                max={36}
                value={numParcelasInput}
                onChange={(e) => setNumParcelasInput(parseInt(e.target.value, 10) || 1)}
                className="h-8 w-20 text-xs text-center"
              />
              <span className="text-slate-500">vezes mensais</span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleGerarParcelas(numParcelasInput)}
              className="h-8 text-xs text-indigo-900 border-indigo-200 hover:bg-indigo-50 font-semibold"
            >
              Recalcular Parcelas Iguais
            </Button>
          </div>

          {/* Lista de Parcelas */}
          <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
            <div className="p-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="font-semibold text-slate-800 text-xs flex items-center gap-1.5">
                <Calendar className="h-4 w-4 text-slate-500" />
                Vencimentos Programados ({parcelas.length})
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleAddParcela}
                className="h-7 text-xs text-indigo-700 hover:text-indigo-900 hover:bg-indigo-50 p-1"
              >
                <Plus className="h-3.5 w-3.5 mr-1" /> Adicionar Parcela
              </Button>
            </div>

            <div className="p-3 space-y-2 max-h-64 overflow-y-auto">
              {parcelas.map((parc, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 items-center p-2 rounded-md bg-slate-50/70 border border-slate-200"
                >
                  <div className="col-span-1 text-center font-mono font-bold text-slate-600 text-xs">
                    #{idx + 1}
                  </div>
                  <div className="col-span-4 space-y-0.5">
                    <Label className="text-[10px] text-slate-500 font-semibold">Vencimento *</Label>
                    <Input
                      type="date"
                      value={parc.vencimento}
                      onChange={(e) => handleUpdateParcela(idx, 'vencimento', e.target.value)}
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                  <div className="col-span-3 space-y-0.5">
                    <Label className="text-[10px] text-slate-500 font-semibold">Valor (R$) *</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min={0}
                      value={parc.valor}
                      onChange={(e) =>
                        handleUpdateParcela(idx, 'valor', parseFloat(e.target.value) || 0)
                      }
                      className="h-8 text-xs font-mono font-bold"
                    />
                  </div>
                  <div className="col-span-3 space-y-0.5">
                    <Label className="text-[10px] text-slate-500 font-semibold">Observação</Label>
                    <Input
                      type="text"
                      placeholder="Identificação..."
                      value={parc.observacao || ''}
                      onChange={(e) => handleUpdateParcela(idx, 'observacao', e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="col-span-1 flex justify-center pt-4">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemoveParcela(idx)}
                      disabled={parcelas.length <= 1}
                      className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600"
                      title="Remover parcela"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            {/* Totalizador e Validação */}
            <div className="p-3 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
              <div className="flex items-center gap-3">
                <div>
                  <span className="text-slate-500 text-[11px]">Soma das Parcelas:</span>{' '}
                  <strong className="font-mono font-bold text-slate-900">
                    {formatCurrency(somaParcelas)}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 text-[11px]">Total da Nota:</span>{' '}
                  <strong className="font-mono font-bold text-slate-900">
                    {formatCurrency(target.valor)}
                  </strong>
                </div>
              </div>

              {temDivergencia && (
                <div className="flex items-center gap-1.5 text-amber-700 bg-amber-50 px-2.5 py-1 rounded border border-amber-200 font-semibold text-[11px]">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>
                    Divergência de {formatCurrency(Math.abs(diferenca))} (
                    {diferenca > 0 ? 'a mais' : 'a menos'})
                  </span>
                </div>
              )}
            </div>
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
            disabled={saving}
            onClick={handleConfirm}
            className="bg-indigo-900 hover:bg-indigo-950 text-white text-xs font-semibold"
          >
            {saving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                Salvando Programação...
              </>
            ) : (
              <>
                <Calendar className="h-3.5 w-3.5 mr-1.5" />
                Salvar Programação de Pagamento
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ServiceInvoiceScheduleDialog
