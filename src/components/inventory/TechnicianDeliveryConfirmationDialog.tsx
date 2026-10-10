import React, { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { StockDeliveryModel, StockDeliveryItem } from '@/types/erp'
import { confirmDeliveryItem, confirmAllDeliveryItems } from '@/services/stockDeliveryService'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import { formatDate } from '@/lib/formatters'
import {
  CheckCircle2,
  AlertTriangle,
  Loader2,
  PackageCheck,
  FileCheck2,
  Printer,
  Boxes,
} from 'lucide-react'

interface TechnicianDeliveryConfirmationDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  delivery: StockDeliveryModel | null
  onSuccess: () => void
  onOpenReceipt: (delivery: StockDeliveryModel) => void
}

export const TechnicianDeliveryConfirmationDialog: React.FC<
  TechnicianDeliveryConfirmationDialogProps
> = ({ open, onOpenChange, delivery, onSuccess, onOpenReceipt }) => {
  const { user } = useAuth()
  const { toast } = useToast()

  const [confirmingItemId, setConfirmingItemId] = useState<string | null>(null)
  const [confirmingAll, setConfirmingAll] = useState(false)
  const [divergenceModeItemId, setDivergenceModeItemId] = useState<string | null>(null)
  const [divergenceQty, setDivergenceQty] = useState<number>(0)
  const [divergenceMotivo, setDivergenceMotivo] = useState<string>('')

  if (!delivery) return null

  const items = delivery.itens || []
  const allConfirmed = items.every((i) => i.confirmado)
  const isTechnicianRecipient = user?.id === delivery.tecnico
  const canConfirm = isTechnicianRecipient || user?.email === 'rogeriodelfrate@gmail.com'

  const handleConfirmSingleItem = async (
    item: StockDeliveryItem,
    customQty?: number,
    motivo?: string,
  ) => {
    if (!user) return
    setConfirmingItemId(item.id)
    try {
      const qtd = customQty !== undefined ? customQty : item.quantidade_enviada
      const res = await confirmDeliveryItem({
        deliveryId: delivery.id,
        itemId: item.id,
        quantidadeRecebida: qtd,
        divergenciaMotivo: motivo,
        tecnicoUsuario: { id: user.id, name: user.name, email: user.email },
      })

      toast({
        title: 'Item confirmado!',
        description: `Recebimento de ${qtd} un de "${item.nome}" confirmado no seu estoque.`,
      })

      setDivergenceModeItemId(null)
      onSuccess()

      if (res.completed) {
        toast({
          title: 'Termo de Recebimento Concluído!',
          description:
            'Todos os itens desta entrega foram confirmados. O Termo está disponível para impressão.',
        })
        onOpenReceipt(res.delivery)
      }
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao confirmar item',
        description: err?.message || 'Falha ao confirmar item da entrega.',
        variant: 'destructive',
      })
    } finally {
      setConfirmingItemId(null)
    }
  }

  const handleConfirmAll = async () => {
    if (!user) return
    setConfirmingAll(true)
    try {
      const updated = await confirmAllDeliveryItems({
        deliveryId: delivery.id,
        tecnicoUsuario: { id: user.id, name: user.name, email: user.email },
      })

      toast({
        title: 'Todos os itens confirmados!',
        description: 'Entrega confirmada integralmente com sucesso e creditada no seu estoque.',
      })

      onSuccess()
      onOpenReceipt(updated)
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao confirmar todos',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setConfirmingAll(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between gap-2">
            <DialogTitle className="flex items-center gap-2 text-slate-900">
              <PackageCheck className="h-5 w-5 text-teal-700" />
              Conferência e Recebimento de Entrega
            </DialogTitle>
            <Badge
              className={`text-xs ${
                delivery.status === 'confirmado_total'
                  ? 'bg-emerald-100 text-emerald-800'
                  : delivery.status === 'confirmado_parcial'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-blue-100 text-blue-800'
              }`}
            >
              {delivery.status === 'confirmado_total'
                ? 'Concluído'
                : delivery.status === 'confirmado_parcial'
                  ? 'Concluído c/ Divergência'
                  : 'Pendente'}
            </Badge>
          </div>
          <DialogDescription className="text-xs text-slate-500">
            Entrega{' '}
            <span className="font-mono font-bold text-slate-800">
              {delivery.numero || delivery.id}
            </span>
            {delivery.expand?.ordem_servico ? ` • OS ${delivery.expand.ordem_servico.numero}` : ''}
            {delivery.expand?.proposta ? ` • Proposta ${delivery.expand.proposta.numero}` : ''}
          </DialogDescription>
        </DialogHeader>

        {/* Informações da Entrega */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1.5">
          <div className="flex items-center justify-between text-slate-600">
            <span>
              Origem:{' '}
              <strong className="text-slate-800">
                {delivery.expand?.localizacao_origem?.nome || 'Estoque Central'}
              </strong>
            </span>
            <span>
              Destino:{' '}
              <strong className="text-teal-800">
                {delivery.expand?.localizacao_destino?.nome || 'Carro do Técnico'}
              </strong>
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-500 text-[11px]">
            <span>
              Técnico Responsável:{' '}
              <strong className="text-slate-700">
                {delivery.expand?.tecnico?.name || delivery.expand?.tecnico?.email}
              </strong>
            </span>
            <span>Enviado em: {formatDate(delivery.data_envio || delivery.created)}</span>
          </div>
          {delivery.observacoes && (
            <div className="text-[11px] text-slate-500 italic pt-1 border-t border-slate-200">
              Obs: {delivery.observacoes}
            </div>
          )}
        </div>

        {/* Regra do Termo */}
        <div className="bg-teal-50 border border-teal-200 rounded p-2.5 text-xs text-teal-900 leading-relaxed">
          <strong>Regra de Conferência Item a Item:</strong> O saldo de cada item é creditado no seu
          veículo assim que você confirma o recebimento. Caso falte algum item físico, aponte a
          divergência para que a diferença seja estornada ao Estoque Central e o Termo reflita a
          realidade.
        </div>

        {/* Lista de Itens para Conferência */}
        <div className="space-y-2.5 py-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Itens da Entrega ({items.length})
            </span>
            {canConfirm && !allConfirmed && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleConfirmAll}
                disabled={confirmingAll || confirmingItemId !== null}
                className="h-7 text-xs border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
              >
                {confirmingAll ? (
                  <Loader2 className="h-3 w-3 animate-spin mr-1" />
                ) : (
                  <CheckCircle2 className="h-3 w-3 mr-1 text-emerald-600" />
                )}
                Confirmar Todos os Itens Enviados
              </Button>
            )}
          </div>

          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden bg-white">
            {items.map((item) => {
              const isConfirming = confirmingItemId === item.id
              const isDivergenceOpen = divergenceModeItemId === item.id

              return (
                <div key={item.id} className="p-3 text-xs space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">{item.nome}</span>
                        <Badge
                          variant="outline"
                          className="text-[9.5px] px-1.5 py-0 font-medium bg-slate-100"
                        >
                          {item.categoria || 'Material'}
                        </Badge>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        Enviado:{' '}
                        <strong>
                          {item.quantidade_enviada} {item.unidade || 'UN'}
                        </strong>
                        {item.codigo ? ` • Cód: ${item.codigo}` : ''}
                      </div>
                    </div>

                    {/* Status de Confirmação do Item */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.confirmado ? (
                        <div className="text-right">
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            Recebido: {item.quantidade_recebida} {item.unidade || 'UN'}
                          </span>
                          {item.divergencia && (
                            <span className="block text-[10px] text-amber-600 font-medium">
                              ⚠️ Divergência registrada
                            </span>
                          )}
                        </div>
                      ) : canConfirm ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleConfirmSingleItem(item)}
                            disabled={isConfirming}
                            className="h-7 text-xs bg-emerald-700 hover:bg-emerald-800 text-white shadow-2xs font-medium"
                          >
                            {isConfirming ? (
                              <Loader2 className="h-3 w-3 animate-spin mr-1" />
                            ) : (
                              <CheckCircle2 className="h-3 w-3 mr-1" />
                            )}
                            Recebi ({item.quantidade_enviada})
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              if (isDivergenceOpen) {
                                setDivergenceModeItemId(null)
                              } else {
                                setDivergenceModeItemId(item.id)
                                setDivergenceQty(item.quantidade_enviada)
                                setDivergenceMotivo('')
                              }
                            }}
                            className="h-7 text-xs border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100"
                            title="Apontar quantidade menor ou avaria"
                          >
                            Divergência
                          </Button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 bg-slate-100 px-2 py-0.5 rounded">
                          Aguardando técnico
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Detalhes de divergência já registrada */}
                  {item.confirmado && item.divergencia && item.divergencia_motivo && (
                    <div className="bg-amber-50 border border-amber-200 rounded p-2 text-[11px] text-amber-900">
                      <strong>Motivo apontado:</strong> {item.divergencia_motivo}
                    </div>
                  )}

                  {/* Mini-Form de Apontamento de Divergência */}
                  {isDivergenceOpen && !item.confirmado && (
                    <div className="bg-amber-50/70 border border-amber-300 rounded-md p-3 space-y-2 mt-2">
                      <div className="font-semibold text-amber-900 text-[11px] flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                        Apontar Quantidade Realmente Recebida
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label className="text-[10px] text-slate-600">
                            Qtd Recebida (máx {item.quantidade_enviada}):
                          </Label>
                          <Input
                            type="number"
                            min="0"
                            max={item.quantidade_enviada}
                            value={divergenceQty}
                            onChange={(e) => setDivergenceQty(Number(e.target.value))}
                            className="h-8 text-xs bg-white font-mono"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px] text-slate-600">Motivo / Observação:</Label>
                          <Input
                            placeholder="Ex: Faltou 1 peça na embalagem / danificado"
                            value={divergenceMotivo}
                            onChange={(e) => setDivergenceMotivo(e.target.value)}
                            className="h-8 text-xs bg-white"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setDivergenceModeItemId(null)}
                          className="h-7 text-xs text-slate-600"
                        >
                          Cancelar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            handleConfirmSingleItem(item, divergenceQty, divergenceMotivo)
                          }
                          disabled={isConfirming}
                          className="h-7 text-xs bg-amber-700 hover:bg-amber-800 text-white font-medium"
                        >
                          {isConfirming ? (
                            <Loader2 className="h-3 w-3 animate-spin mr-1" />
                          ) : (
                            <CheckCircle2 className="h-3 w-3 mr-1" />
                          )}
                          Confirmar Recebimento com Divergência
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        <DialogFooter className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-slate-200">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenReceipt(delivery)}
            className="text-xs border-teal-300 text-teal-800 bg-teal-50 hover:bg-teal-100 flex items-center gap-1.5"
          >
            <Printer className="h-3.5 w-3.5 text-teal-700" />
            Visualizar Termo de Recebimento
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs"
          >
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
